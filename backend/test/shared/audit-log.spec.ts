// GEN-07, A-33: AuditLogService writes append-only entries and serves Member 2's audit-log list.
import { Model, Types } from 'mongoose';
import { AuditLogService, sanitizeDetails } from '../../src/audit/audit-log.service';
import { AuditAction, AuditLog, AuditLogSchema } from '../../src/audit/schemas/audit-log.schema';
import { Role } from '../../src/common/enums';
import { InMemoryMongo, startInMemoryMongo } from '../utils/in-memory-mongo';

describe('AuditLogService (GEN-07)', () => {
  let mongo: InMemoryMongo;
  let model: Model<AuditLog>;
  let audit: AuditLogService;
  const admin = { id: new Types.ObjectId().toString(), role: Role.ADMIN };
  const otherAdmin = { id: new Types.ObjectId().toString(), role: Role.ADMIN };
  const suspendedUser = new Types.ObjectId().toString();

  beforeAll(async () => {
    mongo = await startInMemoryMongo();
    model = mongo.connection.model(AuditLog.name, AuditLogSchema) as unknown as Model<AuditLog>;
    await model.createIndexes();
    audit = new AuditLogService(model);

    await audit.log({
      actor: admin,
      action: AuditAction.ACCOUNT_SUSPENDED,
      targetType: 'USER',
      targetId: suspendedUser,
      details: { reason: 'Abusive posts', temporaryPassword: 'Secret123', nested: { refreshToken: 'abc', note: 'kept' } },
    });
    await audit.log({ actor: admin, action: AuditAction.CONTENT_HIDDEN, targetType: 'POST', targetId: 'p1' });
    await audit.log({ actor: otherAdmin, action: AuditAction.ACCOUNT_REACTIVATED, targetType: 'USER', targetId: suspendedUser });
  });

  afterAll(async () => {
    await mongo?.stop();
  });

  it('stores who did what to which target, and never stores secrets in details', async () => {
    const entry = await model.findOne({ action: AuditAction.ACCOUNT_SUSPENDED }).lean<any>();
    expect(entry).toMatchObject({ actorRole: 'ADMIN', targetType: 'USER', targetId: suspendedUser });
    expect(entry.actorId.toString()).toBe(admin.id);
    expect(entry.details).toEqual({ reason: 'Abusive posts', nested: { note: 'kept' } });
    expect(entry.createdAt).toBeInstanceOf(Date);
    expect(entry).not.toHaveProperty('updatedAt');
  });

  it('writes inside the caller transaction and rolls back with it', async () => {
    const session = await mongo.connection.startSession();
    await expect(
      session.withTransaction(async () => {
        await audit.log({ actor: admin, action: AuditAction.CONTENT_DELETED, targetType: 'POST', targetId: 'p2' }, session);
        throw new Error('the admin action failed');
      }),
    ).rejects.toThrow('the admin action failed');
    await session.endSession();
    expect(await model.countDocuments({ targetId: 'p2' })).toBe(0);
  });

  it('lists newest first with the list envelope', async () => {
    const page = await audit.list({ page: 1, limit: 10 });
    expect(page).toMatchObject({ total: 3, page: 1, totalPages: 1 });
    expect(page.items.map((e) => e.action)).toEqual([
      AuditAction.ACCOUNT_REACTIVATED,
      AuditAction.CONTENT_HIDDEN,
      AuditAction.ACCOUNT_SUSPENDED,
    ]);
  });

  it('filters by action, actor, target and date range', async () => {
    expect((await audit.list({ page: 1, limit: 10, action: AuditAction.CONTENT_HIDDEN })).total).toBe(1);
    expect((await audit.list({ page: 1, limit: 10, actorId: otherAdmin.id })).total).toBe(1);
    expect((await audit.list({ page: 1, limit: 10, targetType: 'USER', targetId: suspendedUser })).total).toBe(2);
    expect((await audit.list({ page: 1, limit: 10, from: new Date(Date.now() + 60_000) })).total).toBe(0);
    expect((await audit.list({ page: 1, limit: 10, to: new Date(Date.now() + 60_000) })).total).toBe(3);
  });

  it('sanitizes nested arrays and keeps ObjectIds and dates as they are', () => {
    const id = new Types.ObjectId();
    const when = new Date();
    expect(sanitizeDetails({ items: [{ password: 'x', ok: 1 }], id, when })).toEqual({ items: [{ ok: 1 }], id, when });
  });

  it('accepts the hotel and room actions Member 5 writes (A-33) and filters on them', async () => {
    const moderator = { id: new Types.ObjectId().toString(), role: Role.HOTEL_MODERATOR };
    const hotelId = new Types.ObjectId().toString();
    const roomId = new Types.ObjectId().toString();
    await audit.log({ actor: admin, action: AuditAction.HOTEL_CREATED, targetType: 'HOTEL', targetId: hotelId });
    for (const action of [
      AuditAction.ROOM_DEACTIVATED,
      AuditAction.ROOM_REACTIVATED,
      AuditAction.ROOM_DELETED,
      AuditAction.ROOM_DATES_BLOCKED,
      AuditAction.ROOM_DATES_UNBLOCKED,
    ]) {
      await audit.log({ actor: moderator, action, targetType: 'ROOM', targetId: roomId, details: { hotelId } });
    }

    expect((await audit.list({ page: 1, limit: 10, action: AuditAction.HOTEL_CREATED })).total).toBe(1);
    const roomEntries = await audit.list({ page: 1, limit: 10, targetType: 'ROOM', targetId: roomId });
    expect(roomEntries.total).toBe(5);
    expect(roomEntries.items.every((e) => e.actorRole === Role.HOTEL_MODERATOR)).toBe(true);
  });
});
