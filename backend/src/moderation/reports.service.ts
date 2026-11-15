// Owner: Member 8. GEN-09 (report content once per item) and GEN-10 (admins dismiss, hide or delete),
// with every admin action written to the audit log (GEN-07, A-33).
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { User } from '../accounts/schemas/user.schema';
import { AuditLogService } from '../audit/audit-log.service';
import { AuditAction } from '../audit/schemas/audit-log.schema';
import type { AuthUser } from '../common/auth/auth-user';
import { Paginated } from '../common/dto/paginated.dto';
import { AccountStatus, ContentType, ReportStatus } from '../common/enums';
import { paginate } from '../common/pagination';
import {
  AdminReportDto,
  CreateReportDto,
  ModerationResultDto,
  ReportAction,
  ReportDto,
  ReportsQueryDto,
  ResolveReportDto,
} from './dto/report.dto';
import { ModerationRegistry } from './moderatable-content';
import { Report, ReportDocument } from './schemas/report.schema';

const DUPLICATE_KEY = 11000;
type LeanReport = Report & { _id: Types.ObjectId };

@Injectable()
export class ReportsService {
  constructor(
    @InjectModel(Report.name) private readonly reportModel: Model<Report>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly registry: ModerationRegistry,
    private readonly audit: AuditLogService,
  ) {}

  // ---------- GEN-09 ----------

  async create(user: AuthUser, dto: CreateReportDto): Promise<ReportDto> {
    const handler = this.registry.get(dto.targetType);
    // A-806: you can only report what you can see, and not your own content.
    if (!(await handler.isReportable(dto.targetId, user.id))) throw contentNotFound();
    if ((await handler.getAuthorId(dto.targetId)) === user.id) {
      throw new BadRequestException({
        code: 'CANNOT_REPORT_OWN_CONTENT',
        message: 'You cannot report your own content',
      });
    }
    try {
      const report = await this.reportModel.create({
        reporterId: new Types.ObjectId(user.id),
        targetType: dto.targetType,
        targetId: new Types.ObjectId(dto.targetId),
        reason: dto.reason,
      });
      return toReportDto(report.toObject() as LeanReport);
    } catch (error) {
      if ((error as { code?: number }).code === DUPLICATE_KEY) {
        throw new ConflictException({ code: 'ALREADY_REPORTED', message: 'You have already reported this item' });
      }
      throw error;
    }
  }

  // ---------- GEN-10 ----------

  async list(query: ReportsQueryDto): Promise<Paginated<AdminReportDto>> {
    const filter: QueryFilter<Report> = { status: query.status ?? ReportStatus.OPEN };
    if (query.targetType) filter.targetType = query.targetType;
    const page = await paginate(this.reportModel, filter, query, {
      allowedSort: ['createdAt', 'resolvedAt'],
      defaultSort: '-createdAt',
    });
    const reports = page.items as LeanReport[];

    const reporterIds = [...new Set(reports.map((r) => r.reporterId.toString()))].map((id) => new Types.ObjectId(id));
    const users = await this.userModel
      .find({ _id: { $in: reporterIds } }, { name: 1, status: 1 })
      .lean()
      .exec();
    const names = new Map(users.map((u) => [u._id.toString(), u]));

    const items = await Promise.all(
      reports.map(async (r) => {
        const reporter = names.get(r.reporterId.toString());
        return {
          ...toReportDto(r),
          reporter:
            reporter && reporter.status !== AccountStatus.DEACTIVATED
              ? { id: reporter._id.toString(), name: reporter.name }
              : { id: null, name: 'Deleted user' },
          contentPreview: await this.preview(r.targetType, r.targetId.toString()),
        };
      }),
    );
    return { ...page, items };
  }

  /** Resolves one open report: DISMISS it, or HIDE / DELETE the content (closing every open report about it). */
  async resolve(id: string, admin: AuthUser, dto: ResolveReportDto): Promise<ModerationResultDto> {
    const report = await this.reportModel.findById(id).exec();
    if (!report) throw new NotFoundException({ code: 'REPORT_NOT_FOUND', message: 'Report not found' });
    if (report.status !== ReportStatus.OPEN) throw alreadyResolved();

    const type = report.targetType;
    const targetId = report.targetId.toString();
    if (dto.action === ReportAction.DISMISS) {
      const closed = await this.reportModel
        .updateOne(
          { _id: report._id, status: ReportStatus.OPEN },
          { $set: closing(ReportStatus.DISMISSED, admin, dto.note) },
        )
        .exec();
      if (closed.modifiedCount === 0) throw alreadyResolved(); // another admin was faster
      await this.audit.log({
        actor: admin,
        action: AuditAction.REPORT_DISMISSED,
        targetType: type,
        targetId,
        details: { reportId: id, note: dto.note },
      });
      return { targetType: type, targetId, action: AuditAction.REPORT_DISMISSED, changed: false, reportsClosed: 1 };
    }
    if (dto.action === ReportAction.HIDE) return this.setHidden(type, targetId, true, admin, dto.note, id);
    return this.deleteContent(type, targetId, admin, dto.note, id);
  }

  /** PATCH /api/admin/content/:type/:id/hide. Hiding closes the item's open reports as CONTENT_HIDDEN. */
  async setHidden(
    type: ContentType,
    targetId: string,
    hidden: boolean,
    admin: AuthUser,
    note?: string,
    reportId?: string,
  ): Promise<ModerationResultDto> {
    const changed = await this.registry.get(type).setHidden(targetId, hidden);
    const reportsClosed = hidden
      ? await this.closeOpenReports(type, [targetId], ReportStatus.CONTENT_HIDDEN, admin, note)
      : 0;
    const action = hidden ? AuditAction.CONTENT_HIDDEN : AuditAction.CONTENT_UNHIDDEN;
    // A-806: one audit entry per real change. Hiding something already hidden (a repeat click, or a second
    // admin at the same moment) writes nothing, unless it still closed open reports.
    if (changed || reportsClosed > 0) {
      await this.audit.log({
        actor: admin,
        action,
        targetType: type,
        targetId,
        details: { reportId, note, reportsClosed, changed },
      });
    }
    return { targetType: type, targetId, action, changed, reportsClosed };
  }

  /** DELETE /api/admin/content/:type/:id. The owner's handler does the cleanup (contract §3). */
  async deleteContent(
    type: ContentType,
    targetId: string,
    admin: AuthUser,
    note?: string,
    reportId?: string,
  ): Promise<ModerationResultDto> {
    const handler = this.registry.get(type);
    const preview = await this.preview(type, targetId);
    await handler.deleteByAdmin(targetId);
    const reportsClosed = await this.closeOpenReports(type, [targetId], ReportStatus.CONTENT_DELETED, admin, note);
    await this.audit.log({
      actor: admin,
      action: AuditAction.CONTENT_DELETED,
      targetType: type,
      targetId,
      details: { reportId, note, reportsClosed, preview },
    });
    return { targetType: type, targetId, action: AuditAction.CONTENT_DELETED, changed: true, reportsClosed };
  }

  /**
   * Closes every OPEN report about these items (contract §2). Also called by the blog when an author deletes
   * their own post or comment, so no open report points at content that no longer exists (A-806).
   */
  async closeOpenReports(
    type: ContentType,
    targetIds: (string | Types.ObjectId)[],
    status: ReportStatus,
    admin?: AuthUser,
    note?: string,
  ): Promise<number> {
    if (targetIds.length === 0) return 0;
    const result = await this.reportModel
      .updateMany(
        {
          targetType: type,
          targetId: { $in: targetIds.map((id) => new Types.ObjectId(id.toString())) },
          status: ReportStatus.OPEN,
        },
        { $set: closing(status, admin, note) },
      )
      .exec();
    return result.modifiedCount;
  }

  private async preview(type: ContentType, id: string): Promise<string | null> {
    if (!this.registry.has(type)) return null;
    const handler = this.registry.get(type);
    return handler.preview ? handler.preview(id) : null;
  }
}

function closing(status: ReportStatus, admin?: AuthUser, note?: string): Partial<ReportDocument> {
  return {
    status,
    resolvedAt: new Date(),
    ...(admin ? { resolvedBy: new Types.ObjectId(admin.id) } : {}),
    ...(note ? { resolutionNote: note } : {}),
  };
}

function toReportDto(r: LeanReport): ReportDto {
  return {
    _id: r._id.toString(),
    targetType: r.targetType,
    targetId: r.targetId.toString(),
    reason: r.reason,
    status: r.status,
    createdAt: r.createdAt,
    resolvedAt: r.resolvedAt,
    resolvedBy: r.resolvedBy?.toString(),
    resolutionNote: r.resolutionNote,
  };
}

function contentNotFound(): NotFoundException {
  return new NotFoundException({ code: 'CONTENT_NOT_FOUND', message: 'Content not found' });
}

function alreadyResolved(): ConflictException {
  return new ConflictException({ code: 'REPORT_ALREADY_RESOLVED', message: 'This report has already been resolved' });
}
