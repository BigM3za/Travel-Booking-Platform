/// <reference types="multer" />
// Owner: Member 5. HTL-01 hotel profile and photos, HTL-02 details, HTL-09/HTL-10 policies,
// and the provider-status contract integration for Member 2 (setActive, ACC-15).
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, QueryFilter, Types } from 'mongoose';
import { AuditLogService } from '../audit/audit-log.service';
import { AuditAction } from '../audit/schemas/audit-log.schema';
import type { AuthUser } from '../common/auth/auth-user';
import { MAX_IMAGES_PER_ENTITY } from '../common/constants';
import { Paginated } from '../common/dto/paginated.dto';
import { Role } from '../common/enums';
import { paginate } from '../common/pagination';
import { City } from '../reference-data/schemas/city.schema';
import { Country } from '../reference-data/schemas/country.schema';
import { UploadsService } from '../uploads/uploads.service';
import { CreateHotelDto, HotelListQueryDto, SetHotelPoliciesDto, UpdateHotelDto } from './dto/hotel.dto';
import { hotelNotFound } from './hotel-errors';
import { canManageHotel, toRoomView } from './hotel-views';
import { Hotel, HotelDocument } from './schemas/hotel.schema';
import { Room } from './schemas/room.schema';

@Injectable()
export class HotelsService {
  constructor(
    @InjectModel(Hotel.name) private readonly providers: Model<Hotel>,
    @InjectModel(Room.name) private readonly rooms: Model<Room>,
    @InjectModel(City.name) private readonly cities: Model<City>,
    @InjectModel(Country.name) private readonly countries: Model<Country>,
    private readonly uploads: UploadsService,
    private readonly audit: AuditLogService,
  ) {}

  /** HTL-01: an admin creates a hotel. City and country come from the reference data. */
  /**
   * HTL-01 (M1 audit F2): GET /api/hotels, the hotel list for the admin screens (pick a hotel for a moderator,
   * deactivate one) and anyone browsing. Admins see every hotel and can filter by isActive; everyone else only sees
   * active ones (ACC-15). No dates needed, unlike search. Paginated and sorted with the shared helper (GEN-05).
   */
  async list(query: HotelListQueryDto, viewer?: AuthUser): Promise<Paginated<HotelListItem>> {
    const filter: QueryFilter<Hotel> = {};
    if (viewer?.role === Role.ADMIN) {
      if (query.isActive !== undefined) filter.isActive = query.isActive;
    } else {
      // Non-admins only ever see active hotels, so asking for deactivated ones gives an empty list.
      filter.isActive = query.isActive === false ? { $in: [] } : true;
    }
    if (query.search) filter.name = { $regex: escapeRegex(query.search), $options: 'i' };
    if (query.cityId) filter.cityId = query.cityId;
    if (query.countryCode) filter.countryCode = query.countryCode;
    const page = await paginate(this.providers, filter, query, {
      allowedSort: ['name', 'starClass', 'ratingAvg', 'createdAt'],
      defaultSort: 'name',
      projection: 'name address cityId countryCode starClass images ratingAvg ratingCount isActive createdAt',
    });
    return {
      ...page,
      items: page.items.map((hotel) => ({
        _id: String((hotel as Hotel & { _id: Types.ObjectId })._id),
        name: hotel.name,
        address: hotel.address,
        cityId: hotel.cityId,
        countryCode: hotel.countryCode,
        starClass: hotel.starClass,
        imageUrl: hotel.images?.[0]?.url ?? null,
        ratingAvg: hotel.ratingAvg ?? null,
        ratingCount: hotel.ratingCount ?? 0,
        isActive: hotel.isActive,
        createdAt: hotel.createdAt,
      })),
    };
  }

  async create(dto: CreateHotelDto, admin: AuthUser): Promise<HotelDocument> {
    await this.assertLocation(dto.cityId, dto.countryCode);
    // GEN-07: the hotel and its HOTEL_CREATED audit entry are saved together, or neither is.
    const session = await this.providers.db.startSession();
    try {
      let hotel!: HotelDocument;
      await session.withTransaction(async () => {
        [hotel] = await this.providers.create(
          [
            {
              name: dto.name,
              address: dto.address,
              cityId: dto.cityId,
              countryCode: dto.countryCode,
              description: dto.description ?? '',
              starClass: dto.starClass,
              amenities: this.uniqueAmenities(dto.amenities ?? []),
            },
          ],
          { session },
        );
        await this.audit.log(
          {
            actor: admin,
            action: AuditAction.HOTEL_CREATED,
            targetType: 'HOTEL',
            targetId: String(hotel._id),
            details: { name: hotel.name },
          },
          session,
        );
      });
      return hotel;
    } finally {
      await session.endSession();
    }
  }

  /**
   * HTL-02: the hotel page. A deactivated hotel (ACC-15) is 404 for the public but still visible to
   * admins and its own moderator (A-500). Inactive rooms are only listed for them too (HTL-06).
   */
  async findDetails(id: string, viewer?: AuthUser) {
    const hotel = await this.providers.findById(id).lean();
    const manager = canManageHotel(viewer, id);
    if (!hotel || (!hotel.isActive && !manager)) throw hotelNotFound();
    const rooms = await this.rooms
      .find({ hotelId: hotel._id, ...(manager ? {} : { isActive: true }) })
      .sort({ name: 1 })
      .lean();
    return { ...hotel, rooms: rooms.map((room) => toRoomView(room)) };
  }

  /** HTL-01: the assigned moderator edits the profile. */
  async update(id: string, dto: UpdateHotelDto): Promise<HotelDocument> {
    if (Object.keys(dto).length === 0) {
      throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Send at least one field to change' });
    }
    const current = await this.providers.findById(id).lean();
    if (!current) throw hotelNotFound();
    if (dto.cityId !== undefined || dto.countryCode !== undefined) {
      await this.assertLocation(dto.cityId ?? current.cityId, dto.countryCode ?? current.countryCode);
    }
    const changes: Partial<Hotel> = { ...dto };
    if (dto.amenities) changes.amenities = this.uniqueAmenities(dto.amenities);
    const hotel = await this.providers.findByIdAndUpdate(
      id,
      { $set: changes },
      { returnDocument: 'after', runValidators: true },
    );
    if (!hotel) throw hotelNotFound();
    return hotel;
  }

  /**
   * HTL-01, GEN-08: add one photo. The 5-photo limit is enforced atomically: the push only happens
   * while the array has fewer than 5 items, so two parallel uploads can never make a 6th.
   */
  async addImage(id: string, file: Express.Multer.File | undefined): Promise<HotelDocument> {
    const current = await this.providers.findById(id).lean();
    if (!current) throw hotelNotFound();
    this.uploads.assertImageCapacity(current.images.length, MAX_IMAGES_PER_ENTITY, 'hotel');
    const image = await this.uploads.saveImage(file); // 400 / 413 on a bad file; nothing stored then
    const updated = await this.providers.findOneAndUpdate(
      { _id: id, [`images.${MAX_IMAGES_PER_ENTITY - 1}`]: { $exists: false } },
      { $push: { images: { ...image, uploadedAt: new Date() } } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updated) {
      await this.uploads.deleteImageFile(image.url); // no orphan file
      const exists = await this.providers.exists({ _id: id });
      if (!exists) throw hotelNotFound();
      this.uploads.assertImageCapacity(MAX_IMAGES_PER_ENTITY, MAX_IMAGES_PER_ENTITY, 'hotel'); // throws 409
    }
    return updated!;
  }

  /** HTL-01, GEN-08: remove one photo and its file. */
  async removeImage(id: string, imageId: string): Promise<HotelDocument> {
    if (!Types.ObjectId.isValid(imageId)) {
      throw new BadRequestException({ code: 'INVALID_ID', message: 'Invalid value for imageId' });
    }
    const before = await this.providers.findOneAndUpdate(
      { _id: id, 'images._id': new Types.ObjectId(imageId) },
      { $pull: { images: { _id: new Types.ObjectId(imageId) } } },
      { returnDocument: 'before' },
    );
    if (!before) {
      if (!(await this.providers.exists({ _id: id }))) throw hotelNotFound();
      throw new NotFoundException({ code: 'IMAGE_NOT_FOUND', message: 'Photo not found on this hotel' });
    }
    const removed = before.images.find((img) => String(img._id) === imageId);
    if (removed) await this.uploads.deleteImageFile(removed.url);
    const after = await this.providers.findById(id);
    if (!after) throw hotelNotFound();
    return after;
  }

  /**
   * HTL-09, HTL-10: replace check-in/out times and refund tiers. Tiers are stored highest threshold first.
   * Reservations keep the copy taken at hold time (A-35), so this never changes existing bookings.
   */
  async setPolicies(id: string, dto: SetHotelPoliciesDto): Promise<HotelDocument> {
    const days = dto.cancellationTiers.map((t) => t.daysBefore);
    if (new Set(days).size !== days.length) {
      throw new BadRequestException({
        code: 'DUPLICATE_TIER_THRESHOLD',
        message: 'Each daysBefore threshold must be unique',
        details: [{ field: 'cancellationTiers', messages: ['each daysBefore value can be used only once'] }],
      });
    }
    const cancellationTiers = [...dto.cancellationTiers]
      .sort((a, b) => b.daysBefore - a.daysBefore)
      .map((t) => ({ daysBefore: t.daysBefore, refundPercent: t.refundPercent }));
    const hotel = await this.providers.findByIdAndUpdate(
      id,
      { $set: { policies: { checkInTime: dto.checkInTime, checkOutTime: dto.checkOutTime, cancellationTiers } } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!hotel) throw hotelNotFound();
    return hotel;
  }

  /** ACC-15, A-19: called by Member 2's provider deactivate/reactivate endpoints. Signature is a contract. */
  async setActive(id: string, isActive: boolean, session?: ClientSession): Promise<HotelDocument> {
    const provider = await this.providers.findByIdAndUpdate(
      id,
      { $set: { isActive } },
      { returnDocument: 'after', runValidators: true, session },
    );
    if (!provider) throw new NotFoundException({ code: 'PROVIDER_NOT_FOUND', message: 'Provider not found' });
    return provider;
  }

  /** City and country must exist in the reference data, and the city must be in that country. */
  private async assertLocation(cityId: string, countryCode: string): Promise<void> {
    const [city, country] = await Promise.all([
      this.cities.findById(cityId).lean(),
      this.countries.findById(countryCode).lean(),
    ]);
    const details = [];
    if (!country) details.push({ field: 'countryCode', messages: [`unknown country "${countryCode}"`] });
    if (!city) details.push({ field: 'cityId', messages: [`unknown city "${cityId}"`] });
    else if (country && city.countryCode !== country._id) {
      details.push({ field: 'cityId', messages: [`city "${cityId}" is not in country "${countryCode}"`] });
    }
    if (details.length) {
      throw new BadRequestException({ code: 'INVALID_LOCATION', message: 'City or country is invalid', details });
    }
  }

  private uniqueAmenities(amenities: string[]): string[] {
    const seen = new Set<string>();
    return amenities.filter((a) => {
      const key = a.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
}

/** One row of GET /api/hotels (HotelListItemDto). */
export interface HotelListItem {
  _id: string;
  name: string;
  address: string;
  cityId: string;
  countryCode: string;
  starClass: number;
  imageUrl: string | null;
  ratingAvg: number | null;
  ratingCount: number;
  isActive: boolean;
  createdAt: Date;
}

/** Search text is matched literally, so "a.b" or "(" can't change the pattern. */
function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
