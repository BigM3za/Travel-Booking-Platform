// Owner: Member 8. GEN-09, GEN-10, A-32. The hide/delete interface of docs/contracts/content-moderation.md §3.
//
// Each content owner implements ModeratableContentService for their type and registers it once at startup:
//
//   @Injectable()
//   export class ReviewModeration implements ModeratableContentService, OnModuleInit {
//     readonly contentType = ContentType.REVIEW;
//     constructor(private readonly registry: ModerationRegistry, ...) {}
//     onModuleInit() { this.registry.register(this); }
//     ...
//   }
//
// (and the owner's module imports ModerationModule). Member 8 registers POST and COMMENT (blog module);
// Member 5 registers REVIEW and Member 7 registers ITINERARY. The moderation module never touches another
// module's collection directly.
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ContentType } from '../common/enums';

export interface ModeratableContentService {
  readonly contentType: ContentType;

  /** For POST /api/reports: true if the item exists and this user may see it. */
  isReportable(id: string, userId: string): Promise<boolean>;

  /** The author's user id, or null if the item doesn't exist. */
  getAuthorId(id: string): Promise<string | null>;

  /**
   * Sets isHidden, with the owner's side effects (counters, ratings). 404 if missing.
   * Returns true only if the flag actually changed: use a conditional update ({ _id, isHidden: !hidden }) so
   * that when two admins act at once, exactly one gets true. Only that one writes the audit entry.
   */
  setHidden(id: string, hidden: boolean): Promise<boolean>;

  /** Admin delete, with the owner's cleanup (contract §3). 404 if missing. */
  deleteByAdmin(id: string): Promise<void>;

  /** Optional: a short text shown to admins in the report list (e.g. a post title). */
  preview?(id: string): Promise<string | null>;
}

@Injectable()
export class ModerationRegistry {
  private readonly handlers = new Map<ContentType, ModeratableContentService>();

  register(handler: ModeratableContentService): void {
    if (this.handlers.has(handler.contentType)) {
      throw new Error(`A moderation handler for ${handler.contentType} is already registered`);
    }
    this.handlers.set(handler.contentType, handler);
  }

  has(type: ContentType): boolean {
    return this.handlers.has(type);
  }

  /**
   * The handler for a type. If its owner hasn't registered one yet, the request fails openly with
   * 501 CONTENT_TYPE_NOT_AVAILABLE instead of pretending to work.
   */
  get(type: ContentType): ModeratableContentService {
    const handler = this.handlers.get(type);
    if (!handler) {
      throw new HttpException(
        {
          code: 'CONTENT_TYPE_NOT_AVAILABLE',
          message: `Moderation of ${type.toLowerCase()}s is not available yet: its module has not registered a moderation handler`,
        },
        HttpStatus.NOT_IMPLEMENTED,
      );
    }
    return handler;
  }
}
