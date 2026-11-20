import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { COOKIE_AUTH } from '../app.setup';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { CurrentUser, Roles, SkipAuth } from '../accounts/decorators/access.decorators';
import type { AuthUser } from '../common/auth/auth-user';
import { Role } from '../common/enums';
import { AcceptPoliciesDto, BookingTypeIdParamDto } from './dto/booking-policy.dto';
import {
  CancelHotelBookingDto, CreatePaymentDto, HotelCancellationResponseDto, PaymentAttemptResponseDto, PaymentDetailsResponseDto,
  PaymentIdParamDto, PoliciesResponseDto, PolicyAcceptanceResponseDto, RefundResponseDto,
  RetryPaymentDto, WebhookReceiptResponseDto,
} from './dto/payment.dto';
import { PaymentsService } from './payments.service';

@ApiTags('Payments')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('bookings/:type/:id')
export class BookingPoliciesController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('policies')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'PAY-02: Get booking policies', description: 'Returns the policy snapshot attached to the signed-in user’s flight or hotel booking.' })
  @ApiOkResponse({ type: PoliciesResponseDto, description: 'Policy details to review before payment.' })
  @ApiStandardErrors(400, 401, 404)
  get(@CurrentUser() user: AuthUser, @Param() params: BookingTypeIdParamDto) {
    return this.payments.policies(params.type, params.id, user.id);
  }

  @Post('accept-policies')
  @Roles(Role.USER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'PAY-02: Accept booking policies', description: 'Records acceptance time and a copy of the policy snapshot for this booking.' })
  @ApiOkResponse({ type: PolicyAcceptanceResponseDto, description: 'The accepted policy snapshot.' })
  @ApiStandardErrors(400, 401, 404, 409)
  accept(@CurrentUser() user: AuthUser, @Param() params: BookingTypeIdParamDto, @Body() dto: AcceptPoliciesDto) {
    return this.payments.acceptPolicies(params.type, params.id, user.id, dto);
  }
}

@ApiTags('Payments')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post()
  @Roles(Role.USER)
  @ApiOperation({ summary: 'PAY-01: Create a payment', description: 'Creates and confirms a Stripe test PaymentIntent for an owned, policy-accepted booking. The server sets the USD amount.' })
  @ApiCreatedResponse({ type: PaymentAttemptResponseDto, description: 'The payment attempt. The client secret is returned only for client-side confirmation if required.' })
  @ApiStandardErrors(400, 401, 404, 409, 503)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreatePaymentDto) {
    return this.payments.createPayment(user.id, dto);
  }

  @Post(':id/retry')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'PAY-01: Retry a payment', description: 'Creates another Stripe PaymentIntent attempt while the booking hold remains active.' })
  @ApiCreatedResponse({ type: PaymentAttemptResponseDto, description: 'The new payment attempt.' })
  @ApiStandardErrors(400, 401, 404, 409, 503)
  retry(@CurrentUser() user: AuthUser, @Param() params: PaymentIdParamDto, @Body() dto: RetryPaymentDto) {
    return this.payments.retryPayment(user.id, params.id, dto);
  }

  @Get(':id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'PAY-01: Get a payment', description: 'Returns a payment attempt owned by the signed-in user.' })
  @ApiOkResponse({ type: PaymentDetailsResponseDto, description: 'The stored payment attempt.' })
  @ApiStandardErrors(400, 401, 404)
  get(@CurrentUser() user: AuthUser, @Param() params: PaymentIdParamDto) {
    return this.payments.getPayment(user.id, params.id);
  }

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @SkipAuth()
  @ApiOperation({ summary: 'PAY-01: Process Stripe webhook', description: 'Verifies the Stripe signature on the raw request body and idempotently processes payment events.' })
  @ApiOkResponse({ type: WebhookReceiptResponseDto, description: 'Stripe event receipt status.' })
  @ApiStandardErrors(400, 503)
  webhook(@Req() request: Request & { rawBody?: Buffer }, @Headers('stripe-signature') signature?: string) {
    return this.payments.handleWebhook(signature, request.rawBody);
  }
}

@ApiTags('Hotel bookings')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('hotel-bookings')
export class HotelCancellationController {
  constructor(private readonly payments: PaymentsService) {}

  @Post(':id/cancel')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-21: Preview or confirm my hotel cancellation', description: 'First send confirm=false to preview the whole-reservation refund. Then send confirm=true with the exact amount and percent from the preview. Confirmation cancels the reservation, releases its rooms and submits any positive refund.' })
  @ApiCreatedResponse({ type: HotelCancellationResponseDto, description: 'The refund preview or the cancelled reservation.' })
  @ApiStandardErrors(400, 401, 404, 409, 503)
  cancel(@CurrentUser() user: AuthUser, @Param() params: PaymentIdParamDto, @Body() dto: CancelHotelBookingDto) {
    return this.payments.cancelHotel(user.id, params.id, dto);
  }
}

@ApiTags('Payments')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('refunds')
export class RefundsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get(':id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'PAY-03: Get my refund', description: 'Returns a refund created for one of the signed-in user’s cancelled bookings.' })
  @ApiOkResponse({ type: RefundResponseDto, description: 'Refund status and amount.' })
  @ApiStandardErrors(400, 401, 404)
  get(@CurrentUser() user: AuthUser, @Param() params: PaymentIdParamDto) {
    return this.payments.getRefund(user.id, params.id);
  }
}
