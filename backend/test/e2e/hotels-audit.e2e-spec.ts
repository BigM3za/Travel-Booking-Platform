// Owner: Member 5. GEN-07 (A-33, contract shared-services.md §3): audit entries for hotel and room actions.
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditLogService } from '../../src/audit/audit-log.service';
import { AuditAction } from '../../src/audit/schemas/audit-log.schema';
import type { AuthUser } from '../../src/common/auth/auth-user';
import { ProviderType, Role, RoomNightKind } from '../../src/common/enums';
import { RoomNight } from '../../src/hotels/schemas/room-night.schema';
import { Room } from '../../src/hotels/schemas/room.schema';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Hotels: audit log entries for hotel and room actions (GEN-07)', () => {
  let t: TestApp;
  let rooms: Model<Room>;
  let nights: Model<RoomNight>;
  let counter = 0;

  const adminUser: AuthUser = { id: new Types.ObjectId().toString(), email: 'audit-admin@test.com', role: Role.ADMIN };
  const admin = asUser(adminUser);

  /** A hotel (created by the admin), its moderator, and one room with a bookable range in January 2030. */
  async function setup() {
    const hotel = await t.http
      .post('/api/hotels')
      .set(...admin)
      .send({ name: `Audit ${++counter}`, address: '1 St', cityId: 'cairo', countryCode: 'EG', starClass: 3 })
      .expect(201);
    const hotelId = hotel.body._id as string;
    const moderatorUser: AuthUser = {
      id: new Types.ObjectId().toString(),
      email: `audit-mod-${hotelId}@test.com`,
      role: Role.HOTEL_MODERATOR,
      moderatorAssignment: { providerType: ProviderType.HOTEL, providerId: hotelId },
    };
    const moderator = asUser(moderatorUser);
    const room = await t.http
      .post(`/api/hotels/${hotelId}/rooms`)
      .set(...moderator)
      .send({ name: '101', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 80 })
      .expect(201);
    const roomId = room.body._id as string;
    await t.http
      .post(`/api/hotels/${hotelId}/rooms/${roomId}/availability`)
      .set(...moderator)
      .send({ startDate: '2030-01-01', endDate: '2030-02-01' })
      .expect(201);
    return { hotelId, roomId, moderator, moderatorUser, base: `/api/hotels/${hotelId}/rooms/${roomId}` };
  }

  /** The audit entries for one target, oldest first. */
  function entriesFor(targetId: string) {
    return t.connection.collection('audit_logs').find({ targetId }).sort({ createdAt: 1, _id: 1 }).toArray();
  }

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    rooms = t.app.get(getModelToken(Room.name));
    nights = t.app.get(getModelToken(RoomNight.name));
    await Promise.all([rooms.init(), nights.init(), t.connection.model('Hotel').init()]);
    await t.connection.model('Country').create({ _id: 'EG', code: 'EG', name: 'Egypt', currency: 'EGP' });
    await t.connection
      .model('City')
      .create({ _id: 'cairo', cityId: 'cairo', name: 'Cairo', countryCode: 'EG', timezone: 'Africa/Cairo' });
  });

  afterAll(async () => {
    await t.close();
  });

  it('HOTEL_CREATED: creating a hotel logs the admin, the hotel and its name', async () => {
    const { hotelId } = await setup();
    const entries = await entriesFor(hotelId);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      action: AuditAction.HOTEL_CREATED,
      actorRole: Role.ADMIN,
      targetType: 'HOTEL',
      details: { name: expect.stringMatching(/^Audit \d+$/) },
    });
    expect(String(entries[0].actorId)).toBe(adminUser.id);
  });

  it('ROOM_DEACTIVATED and ROOM_REACTIVATED: one entry per real change, by the moderator', async () => {
    const { hotelId, roomId, base, moderator, moderatorUser } = await setup();
    await t.http
      .patch(base)
      .set(...moderator)
      .send({ isActive: false })
      .expect(200);
    await t.http
      .patch(base)
      .set(...moderator)
      .send({ isActive: false })
      .expect(200); // already inactive: no entry
    await t.http
      .patch(base)
      .set(...moderator)
      .send({ isActive: true })
      .expect(200);
    await t.http
      .patch(base)
      .set(...moderator)
      .send({ isActive: true })
      .expect(200); // already active: no entry
    await t.http
      .patch(base)
      .set(...moderator)
      .send({ pricePerNight: 95 })
      .expect(200); // not audited

    const entries = await entriesFor(roomId);
    expect(entries.map((e) => e.action)).toEqual([AuditAction.ROOM_DEACTIVATED, AuditAction.ROOM_REACTIVATED]);
    for (const entry of entries) {
      expect(entry).toMatchObject({ actorRole: Role.HOTEL_MODERATOR, targetType: 'ROOM', details: { hotelId } });
      expect(String(entry.actorId)).toBe(moderatorUser.id);
    }
  });

  it('ROOM_DATES_BLOCKED and ROOM_DATES_UNBLOCKED: the dates are in details; refused requests log nothing', async () => {
    const { hotelId, roomId, base, moderator } = await setup();
    const blocked = await t.http
      .patch(`${base}/availability`)
      .set(...moderator)
      .send({ action: 'BLOCK', startDate: '2030-01-10', endDate: '2030-01-13' })
      .expect(200);
    const blockId = blocked.body.blockId as string;
    await t.http
      .patch(`${base}/availability`)
      .set(...moderator)
      .send({ action: 'BLOCK', startDate: '2030-01-12', endDate: '2030-01-14' })
      .expect(409); // overlaps the block: no entry
    await t.http
      .patch(`${base}/availability`)
      .set(...moderator)
      .send({ action: 'UNBLOCK', blockId })
      .expect(200);
    await t.http
      .patch(`${base}/availability`)
      .set(...moderator)
      .send({ action: 'UNBLOCK', blockId })
      .expect(404); // gone: no entry

    const entries = await entriesFor(roomId);
    expect(entries.map((e) => e.action)).toEqual([AuditAction.ROOM_DATES_BLOCKED, AuditAction.ROOM_DATES_UNBLOCKED]);
    const dates = { hotelId, blockId, startDate: '2030-01-10', endDate: '2030-01-13', nights: 3 };
    expect(entries[0]).toMatchObject({ targetType: 'ROOM', details: dates });
    expect(entries[1]).toMatchObject({ targetType: 'ROOM', details: dates });
  });

  it('ROOM_DELETED: deleting a never-reserved room logs it with its name', async () => {
    const { hotelId, roomId, base, moderator } = await setup();
    await t.http
      .delete(base)
      .set(...moderator)
      .expect(204);
    const entries = await entriesFor(roomId);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      action: AuditAction.ROOM_DELETED,
      actorRole: Role.HOTEL_MODERATOR,
      targetType: 'ROOM',
      details: { hotelId, name: '101' },
    });
  });

  it('if the audit write fails, the action is rolled back (500 and nothing changes)', async () => {
    const { roomId, base, moderator } = await setup();
    const audit = t.app.get(AuditLogService);
    const spy = jest.spyOn(audit, 'log').mockRejectedValue(new Error('Simulated audit failure'));
    try {
      await t.http
        .post('/api/hotels')
        .set(...admin)
        .send({ name: 'Rollback Hotel', address: '1 St', cityId: 'cairo', countryCode: 'EG', starClass: 3 })
        .expect(500);
      expect(await t.connection.model('Hotel').countDocuments({ name: 'Rollback Hotel' })).toBe(0);

      await t.http
        .patch(base)
        .set(...moderator)
        .send({ isActive: false })
        .expect(500);
      expect((await rooms.findById(roomId).lean())!.isActive).toBe(true);

      await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'BLOCK', startDate: '2030-01-10', endDate: '2030-01-13' })
        .expect(500);
      expect(await nights.countDocuments({ roomId: new Types.ObjectId(roomId), kind: RoomNightKind.BLOCKED })).toBe(0);

      await t.http
        .delete(base)
        .set(...moderator)
        .expect(500);
      expect(await rooms.exists({ _id: roomId })).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });
});
