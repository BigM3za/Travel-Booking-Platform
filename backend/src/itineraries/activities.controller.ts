// Owner: Member 7. Activities controller: ITN-10, ITN-12, GEN-08.
import {
  Body,
  Controller,
  Delete,
  Param,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { COOKIE_AUTH } from '../app.setup';
import { Roles } from '../accounts/decorators/access.decorators';
import { Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { ApiImageUpload, ImageUploadInterceptor } from '../uploads/image-upload';
import {
  ActivityIdParamDto,
  ActivityImageParamDto,
  UpdateActivityDto,
} from './dto/activity.dto';
import { ItineraryDto } from './dto/itinerary-response.dto';
import { ItinerariesService } from './itineraries.service';
import { requireUser } from './itinerary-access';

@ApiTags('Itineraries')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('activities')
export class ActivitiesController {
  constructor(private readonly itinerariesService: ItinerariesService) {}

  @Patch(':id')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-10: Update an activity',
    description: 'Update activity name, description, time (HH:mm) or cost.',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  updateActivity(
    @Req() request: Request,
    @Param() params: ActivityIdParamDto,
    @Body() dto: UpdateActivityDto,
  ) {
    return this.itinerariesService.updateActivity(requireUser(request), params.id, dto);
  }

  @Delete(':id')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-10: Delete an activity',
    description: 'Removes the activity and deletes its uploaded image files from disk.',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  removeActivity(@Req() request: Request, @Param() params: ActivityIdParamDto) {
    return this.itinerariesService.removeActivity(requireUser(request), params.id);
  }

  @Post(':id/images')
  @Roles(Role.USER)
  @UseInterceptors(ImageUploadInterceptor)
  @ApiImageUpload()
  @ApiOperation({
    summary: 'ITN-12: Upload an activity image',
    description: 'Attaches an image (JPG/PNG, ≤ 5 MB, max 5 per activity under GEN-08).',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404, 409, 413)
  addImage(
    @Req() request: Request,
    @Param() params: ActivityIdParamDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.itinerariesService.addActivityImage(requireUser(request), params.id, file);
  }

  @Delete(':id/images/:imageId')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-12: Delete an activity image',
    description: 'Removes an image from the activity and deletes the file from disk.',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  removeImage(@Req() request: Request, @Param() params: ActivityImageParamDto) {
    return this.itinerariesService.removeActivityImage(requireUser(request), params.id, params.imageId);
  }
}
