// Owner: Member 8. BLG-05 and BLG-07 (comments), BLG-06 (likes).
import { Body, Controller, Delete, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import { COOKIE_AUTH } from '../app.setup';
import type { AuthUser } from '../common/auth/auth-user';
import { Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { CommentsService } from './comments.service';
import { CommentBodyDto, CommentDto, LikeStatusDto } from './dto/comment.dto';
import { LikesService } from './likes.service';

@ApiTags('Blog: Comments')
@Controller()
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Post('posts/:id/comments')
  @Roles(Role.USER)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'BLG-05: Comment on a published post',
    description: 'Non-empty, at most 500 characters. Comments appear on the post page in chronological order.',
  })
  @ApiCreatedResponse({ type: CommentDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  create(@Param('id') postId: string, @Body() dto: CommentBodyDto, @CurrentUser() user: AuthUser) {
    return this.comments.create(postId, user, dto.body);
  }

  @Patch('comments/:id')
  @Roles(Role.USER)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({ summary: 'BLG-07: Edit my comment' })
  @ApiOkResponse({ type: CommentDto })
  @ApiStandardErrors(400, 401, 403, 404)
  update(@Param('id') id: string, @Body() dto: CommentBodyDto, @CurrentUser() user: AuthUser) {
    return this.comments.update(id, user, dto.body);
  }

  @Delete('comments/:id')
  @Roles(Role.USER)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({ summary: 'BLG-07: Delete my comment' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiStandardErrors(400, 401, 403, 404)
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.comments.remove(id, user);
  }
}

@ApiTags('Blog: Likes')
@Controller('posts/:id/like')
export class LikesController {
  constructor(private readonly likes: LikesService) {}

  @Post()
  @Roles(Role.USER)
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'BLG-06: Like a post',
    description: 'At most one like per user per post: a second like is 409 ALREADY_LIKED. Returns the new like count.',
  })
  @ApiOkResponse({ type: LikeStatusDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  like(@Param('id') postId: string, @CurrentUser() user: AuthUser) {
    return this.likes.like(postId, user);
  }

  @Delete()
  @Roles(Role.USER)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'BLG-06: Remove my like',
    description: 'Returns the new like count. 404 LIKE_NOT_FOUND if you had not liked it.',
  })
  @ApiOkResponse({ type: LikeStatusDto })
  @ApiStandardErrors(400, 401, 403, 404)
  unlike(@Param('id') postId: string, @CurrentUser() user: AuthUser) {
    return this.likes.unlike(postId, user);
  }
}
