// Owner: Member 2. Global guards protect all routes unless explicitly public.
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditModule } from '../audit/audit.module';
import { FlightBookingsModule } from '../flight-bookings/flight-bookings.module';
import { FlightsModule } from '../flights/flights.module';
import { HotelBookingsModule } from '../hotel-bookings/hotel-bookings.module';
import { HotelsModule } from '../hotels/hotels.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AccountsService } from './accounts.service';
import { AdminController } from './admin.controller';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { BookingsAdminService } from './bookings-admin.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { ModeratorAssignmentGuard } from './guards/moderator-assignment.guard';
import { RolesGuard } from './guards/roles.guard';
import { User, UserSchema } from './schemas/user.schema';
import { Session, SessionSchema } from './schemas/session.schema';
import { TokenService } from './token.service';
import { ProviderAdminService } from './provider-admin.service';
import { UsersController } from './users.controller';
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Session.name, schema: SessionSchema },
    ]),
    AuditModule,
    NotificationsModule,
    FlightsModule,
    HotelsModule,
    FlightBookingsModule,
    HotelBookingsModule,
  ],
  controllers: [AuthController, UsersController, AdminController],
  providers: [
    ProviderAdminService,
    TokenService,
    AuthService,
    AccountsService,
    BookingsAdminService,
    JwtAuthGuard,
    RolesGuard,
    ModeratorAssignmentGuard,
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
    { provide: APP_GUARD, useExisting: RolesGuard },
    { provide: APP_GUARD, useExisting: ModeratorAssignmentGuard },
  ],
  exports: [MongooseModule, JwtAuthGuard, RolesGuard, ModeratorAssignmentGuard],
})
export class AccountsModule {}
