// Owner: Member 3. FLT-04, FLT-05, FLT-22, FLT-23, FLT-26, FLT-06.
// Implements docs/contracts/cabin-inventory.md. Member 4 calls these methods and never writes cabins.* directly.
// Every change is ONE atomic update: the availability condition is in the filter and the change is an $inc.
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model } from 'mongoose';
import { FlightStatus } from '../common/enums';
import { Flight, FlightDocument } from './schemas/flight.schema';

@Injectable()
export class CabinInventoryService {
  constructor(@InjectModel(Flight.name) private readonly flightModel: Model<Flight>) {}

  /** FLT-22: move n seats from available to held. 404 / 409 when it cannot. */
  async hold(flightId: string, cabinId: string, n: number, session?: ClientSession): Promise<FlightDocument> {
    const flight = await this.flightModel.findOneAndUpdate(
      {
        _id: flightId,
        status: FlightStatus.SCHEDULED,
        departureAt: { $gt: new Date() },
        cabins: { $elemMatch: { _id: cabinId, seatsAvailable: { $gte: n } } },
      },
      { $inc: { 'cabins.$.seatsAvailable': -n, 'cabins.$.seatsHeld': n } },
      { returnDocument: 'after', session },
    );
    if (flight) return flight;

    // The atomic update already failed. This read only chooses the error message.
    const current = await this.flightModel
      .findById(flightId)
      .session(session ?? null)
      .lean();
    if (!current) throw new NotFoundException({ code: 'FLIGHT_NOT_FOUND', message: 'Flight not found' });
    if (!current.cabins.some((c) => String(c._id) === String(cabinId))) {
      throw new NotFoundException({ code: 'CABIN_NOT_FOUND', message: 'Cabin not found' });
    }
    if (current.status !== FlightStatus.SCHEDULED || current.departureAt <= new Date()) {
      throw new ConflictException({ code: 'FLIGHT_NOT_BOOKABLE', message: 'Flight is not bookable' });
    }
    throw new ConflictException({ code: 'NOT_ENOUGH_SEATS', message: 'Not enough seats available' });
  }

  /** FLT-23: payment verified. Move n seats from held to booked. */
  confirm(flightId: string, cabinId: string, n: number, session?: ClientSession): Promise<FlightDocument> {
    return this.move(flightId, cabinId, n, 'seatsHeld', 'seatsBooked', session);
  }

  /** FLT-22: hold expired or payment failed. Move n seats from held back to available. */
  release(flightId: string, cabinId: string, n: number, session?: ClientSession): Promise<FlightDocument> {
    return this.move(flightId, cabinId, n, 'seatsHeld', 'seatsAvailable', session);
  }

  /** FLT-26, FLT-06: confirmed booking cancelled. Move n seats from booked back to available. */
  cancelBooked(flightId: string, cabinId: string, n: number, session?: ClientSession): Promise<FlightDocument> {
    return this.move(flightId, cabinId, n, 'seatsBooked', 'seatsAvailable', session);
  }

  /** FLT-05: moderator raises (delta > 0) or lowers (delta < 0) a cabin's capacity. */
  async changeCapacity(flightId: string, cabinId: string, delta: number): Promise<FlightDocument> {
    if (!Number.isInteger(delta) || delta === 0) {
      throw new ConflictException({ code: 'INVALID_CAPACITY_CHANGE', message: 'Capacity change must be a non-zero integer' });
    }
    const d = Math.abs(delta);
    const match =
      delta > 0
        ? { _id: cabinId }
        : { _id: cabinId, seatsAvailable: { $gte: d }, seatsTotal: { $gt: d } };
    const flight = await this.flightModel.findOneAndUpdate(
      { _id: flightId, status: FlightStatus.SCHEDULED, cabins: { $elemMatch: match } },
      { $inc: { 'cabins.$.seatsTotal': delta, 'cabins.$.seatsAvailable': delta } },
      { returnDocument: 'after' },
    );
    if (flight) return flight;

    const current = await this.flightModel.findById(flightId).lean();
    if (!current) throw new NotFoundException({ code: 'FLIGHT_NOT_FOUND', message: 'Flight not found' });
    if (!current.cabins.some((c) => String(c._id) === String(cabinId))) {
      throw new NotFoundException({ code: 'CABIN_NOT_FOUND', message: 'Cabin not found' });
    }
    if (current.status !== FlightStatus.SCHEDULED) {
      throw new ConflictException({ code: 'FLIGHT_NOT_EDITABLE', message: 'Only Scheduled flights can be edited' });
    }
    throw new ConflictException({
      code: 'SEATS_BELOW_BOOKED',
      message: "Can't go below seats already booked or held, and a cabin keeps at least 1 seat",
    });
  }

  /** Shared by confirm / release / cancelBooked: move n seats from one counter to another, atomically. */
  private async move(
    flightId: string,
    cabinId: string,
    n: number,
    from: 'seatsHeld' | 'seatsBooked',
    to: 'seatsBooked' | 'seatsAvailable',
    session?: ClientSession,
  ): Promise<FlightDocument> {
    const flight = await this.flightModel.findOneAndUpdate(
      { _id: flightId, cabins: { $elemMatch: { _id: cabinId, [from]: { $gte: n } } } },
      { $inc: { [`cabins.$.${from}`]: -n, [`cabins.$.${to}`]: n } },
      { returnDocument: 'after', session },
    );
    if (!flight) {
      throw new ConflictException({
        code: 'INVENTORY_CONFLICT',
        message: `Cannot move ${n} seat(s) from ${from} to ${to}`,
      });
    }
    return flight;
  }
}
