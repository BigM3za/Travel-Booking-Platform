import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, PipelineStage } from 'mongoose';
import { parseSort } from '../common/pagination';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { BookingsQueryDto } from './dto/accounts.dto';

/** Read-only aggregation over both exported booking schemas; pagination happens AFTER the union. */
@Injectable()
export class BookingsAdminService {
  constructor(@InjectModel(FlightBooking.name) private readonly flights: Model<FlightBooking>) {}
  async list(query: BookingsQueryDto) {
    if (query.from && query.to && query.from > query.to)
      throw new BadRequestException({ code: 'INVALID_DATE_RANGE', message: 'from must be before or equal to to' });
    const projection = (
      type: 'flight' | 'hotel',
    ): (PipelineStage.Match | PipelineStage.Lookup | PipelineStage.Project | PipelineStage.Set)[] => {
      const flight = type === 'flight';
      const dateField = flight ? 'firstDepartureAt' : 'checkIn';
      return [
        {
          $match: {
            ...(query.type && query.type !== type ? { _id: { $exists: false } } : {}),
            ...(query.status ? { status: query.status } : {}),
            ...(query.from || query.to
              ? {
                  [dateField]: { ...(query.from ? { $gte: query.from } : {}), ...(query.to ? { $lte: query.to } : {}) },
                }
              : {}),
          },
        },
        { $set: { accountUserId: { $convert: { input: '$userId', to: 'objectId', onError: null, onNull: null } } } },
        {
          $lookup: {
            from: 'users',
            localField: 'accountUserId',
            foreignField: '_id',
            as: 'account',
            pipeline: [{ $project: { _id: 0, id: { $toString: '$_id' }, name: 1, email: 1 } }],
          },
        },
        {
          $lookup: {
            from: flight ? 'airlines' : 'hotels',
            localField: flight ? 'segments.airlineId' : 'hotelId',
            foreignField: '_id',
            as: 'providers',
            pipeline: [{ $project: { _id: 0, id: { $toString: '$_id' }, name: 1 } }],
          },
        },
        {
          $project: {
            _id: 1,
            id: { $toString: '$_id' },
            type: { $literal: type },
            reference: 1,
            status: 1,
            createdAt: 1,
            startAt: `$${dateField}`,
            endAt: flight ? '$lastArrivalAt' : '$checkOut',
            amount: flight ? '$pricing.total' : '$total',
            currency: flight ? '$pricing.currency' : '$currency',
            user: { $ifNull: [{ $arrayElemAt: ['$account', 0] }, { id: { $toString: '$userId' } }] },
            providers: 1,
          },
        },
      ];
    };
    const sort = parseSort(query.sort, {
      allowedSort: ['createdAt', 'startAt', 'endAt', 'amount', 'status'],
      defaultSort: '-createdAt',
    }) as Record<string, 1 | -1>;
    const [result] = await this.flights.aggregate([
      ...projection('flight'),
      { $unionWith: { coll: 'hotel_bookings', pipeline: projection('hotel') } },
      {
        $facet: {
          items: [
            { $sort: { ...sort, type: 1 } },
            { $skip: (query.page - 1) * query.limit },
            { $limit: query.limit },
            { $unset: '_id' },
          ],
          count: [{ $count: 'total' }],
        },
      },
    ]);
    const total = result.count[0]?.total ?? 0;
    return {
      items: result.items,
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    };
  }
}
