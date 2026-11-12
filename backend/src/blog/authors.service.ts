// Owner: Member 8. BLG-12: the public author page (name, join date, published posts, public itineraries).
// Public itineraries are Member 7's data; this only reads them, with the same visibility rules as
// Member 7's public search (ITN-20: PUBLIC and not hidden).
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import { User } from '../accounts/schemas/user.schema';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { AccountStatus, Role, Visibility } from '../common/enums';
import { Itinerary } from '../itineraries/schemas/itinerary.schema';
import { AuthorPageDto } from './dto/post.dto';
import { PostsService } from './posts.service';

/** At most this many public itineraries are listed on the author page (A-805). */
export const AUTHOR_PAGE_MAX_ITINERARIES = 50;

@Injectable()
export class AuthorsService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Itinerary.name) private readonly itineraryModel: Model<Itinerary>,
    private readonly posts: PostsService,
  ) {}

  async getAuthorPage(id: string, query: ListQueryDto): Promise<AuthorPageDto> {
    if (!isValidObjectId(id)) throw authorNotFound();
    const user = await this.userModel.findById(id, { name: 1, role: 1, status: 1, createdAt: 1 }).lean().exec();
    // A-50: a deactivated account has no public page. A-805: only travellers (role USER) have one.
    if (!user || user.status === AccountStatus.DEACTIVATED || user.role !== Role.USER) throw authorNotFound();

    const authorId = new Types.ObjectId(id);
    const [posts, itineraries] = await Promise.all([
      this.posts.listByAuthor(authorId, query),
      this.itineraryModel
        // Member 7 notes that older itineraries may store ownerId as a string; match both.
        .find(
          { ownerId: { $in: [authorId, id] }, visibility: Visibility.PUBLIC, isHidden: false },
          { title: 1, countries: 1, startDate: 1, dayCount: 1 },
        )
        .sort({ createdAt: -1, _id: 1 })
        .limit(AUTHOR_PAGE_MAX_ITINERARIES)
        .lean()
        .exec(),
    ]);

    return {
      id,
      name: user.name,
      joinedAt: (user as unknown as { createdAt: Date }).createdAt,
      posts,
      itineraries: itineraries.map((i) => ({
        _id: i._id.toString(),
        title: i.title,
        countries: i.countries,
        startDate: i.startDate,
        dayCount: i.dayCount,
      })),
    };
  }
}

function authorNotFound(): NotFoundException {
  return new NotFoundException({ code: 'AUTHOR_NOT_FOUND', message: 'Author not found' });
}
