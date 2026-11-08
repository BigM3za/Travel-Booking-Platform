// Owner: Member 3. FLT-01 airline profile endpoints, FLT-08 and FLT-09 policy endpoints.
import { Body, Controller, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { assertModeratorAssignment } from '../accounts/access';
import { CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import { COOKIE_AUTH } from '../app.setup';
import type { AuthUser } from '../common/auth/auth-user';
import { Public } from '../common/decorators/public.decorator';
import { ProviderType, Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { AirlinesService } from './airlines.service';
import { SetBaggagePolicyDto, SetCancellationPolicyDto } from './dto/airline-policy.dto';
import { AirlineDto, CreateAirlineDto, UpdateAirlineDto } from './dto/airline.dto';

@ApiTags('Airlines')
@Controller('airlines')
export class AirlinesController {
  constructor(private readonly airlines: AirlinesService) {}

  @Post()
  @Roles(Role.ADMIN)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({ summary: 'FLT-01: Create an airline (admin)' })
  @ApiCreatedResponse({ type: AirlineDto })
  @ApiStandardErrors(400, 401, 403, 409)
  create(@Body() dto: CreateAirlineDto) {
    return this.airlines.create(dto);
  }

  @Get(':id')
  @Public()
  @ApiOperation({ summary: 'FLT-01: Get an airline' })
  @ApiOkResponse({ type: AirlineDto })
  @ApiStandardErrors(400, 404)
  findOne(@Param('id') id: string) {
    return this.airlines.findOne(id);
  }

  @Patch(':id')
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({ summary: 'FLT-01: Edit my airline name and code (assigned moderator)' })
  @ApiOkResponse({ type: AirlineDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  update(@Param('id') id: string, @Body() dto: UpdateAirlineDto, @CurrentUser() user: AuthUser) {
    assertModeratorAssignment(user, ProviderType.AIRLINE, id);
    return this.airlines.update(id, dto);
  }

  @Put(':id/baggage-policy')
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({ summary: 'FLT-08: Set my airline baggage policy (assigned moderator)' })
  @ApiOkResponse({ type: AirlineDto })
  @ApiStandardErrors(400, 401, 403, 404)
  setBaggagePolicy(@Param('id') id: string, @Body() dto: SetBaggagePolicyDto, @CurrentUser() user: AuthUser) {
    assertModeratorAssignment(user, ProviderType.AIRLINE, id);
    return this.airlines.setBaggagePolicy(id, dto);
  }

  @Put(':id/cancellation-policy')
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({ summary: 'FLT-09: Set my airline cancellation policy (assigned moderator)' })
  @ApiOkResponse({ type: AirlineDto })
  @ApiStandardErrors(400, 401, 403, 404)
  setCancellationPolicy(
    @Param('id') id: string,
    @Body() dto: SetCancellationPolicyDto,
    @CurrentUser() user: AuthUser,
  ) {
    assertModeratorAssignment(user, ProviderType.AIRLINE, id);
    return this.airlines.setCancellationPolicy(id, dto);
  }
}
