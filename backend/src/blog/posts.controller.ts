// Owner: Member 8. BLG-01, BLG-02, BLG-03, BLG-04, BLG-08.
// Route order: /posts/mine is declared before /posts/:id (api-conventions.md §1).
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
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
import { Public } from '../common/decorators/public.decorator';
import { Role } from '../common/enums';
import { ApiPaginatedResponse, ApiStandardErrors } from '../common/swagger/decorators';
import {
  CreatePostDto,
  MyPostDto,
  MyPostsQueryDto,
  PostDetailDto,
  PostDto,
  PostsQueryDto,
  PostSummaryDto,
  UpdatePostDto,
} from './dto/post.dto';
import { PostsService } from './posts.service';

@ApiTags('Blog: Posts')
@Controller('posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Post()
  @Roles(Role.USER)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'BLG-01: Create a post (Draft or Published)',
    description:
      'Title and body are required; tags are optional (BLG-08: at most 5, each at most 30 characters). ' +
      'status defaults to DRAFT. Add images afterwards with POST /api/posts/{id}/images (BLG-10). Registered travellers only (A-800).',
  })
  @ApiCreatedResponse({ type: PostDto })
  @ApiStandardErrors(400, 401, 403)
  create(@Body() dto: CreatePostDto, @CurrentUser() user: AuthUser) {
    return this.posts.create(user, dto);
  }

  @Get()
  @Public()
  @ApiOperation({
    summary: 'BLG-02: List published posts',
    description:
      'Paginated, newest first by default, optionally filtered by tag. Drafts, hidden posts (GEN-10) and posts of deactivated accounts (A-50) are never listed.',
  })
  @ApiPaginatedResponse(PostSummaryDto)
  @ApiStandardErrors(400)
  list(@Query() query: PostsQueryDto) {
    return this.posts.listPublic(query);
  }

  @Get('mine')
  @Roles(Role.USER)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'BLG-03: List my posts, drafts included',
    description:
      'Title, status, dates, like count and comment count of every post you wrote. Filter with ?status=DRAFT or PUBLISHED.',
  })
  @ApiPaginatedResponse(MyPostDto)
  @ApiStandardErrors(400, 401, 403)
  listMine(@Query() query: MyPostsQueryDto, @CurrentUser() user: AuthUser) {
    return this.posts.listMine(user, query);
  }

  @Get(':id')
  @Public()
  @ApiOperation({
    summary: 'BLG-02: View a post',
    description:
      'Title, author, date, body, tags, images, like count and comments. Guests see published posts only; ' +
      'the author also sees their drafts and hidden posts, and admins see everything. Liking, commenting and reporting need login.',
  })
  @ApiOkResponse({ type: PostDetailDto })
  @ApiStandardErrors(400, 404)
  findOne(@Param('id') id: string, @CurrentUser() user: AuthUser | undefined) {
    return this.posts.findOneForViewer(id, user);
  }

  @Patch(':id')
  @Roles(Role.USER)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'BLG-04: Edit my post',
    description:
      'Only the author. Send any of title, body, tags (BLG-08, replaces the list) and status (publish a draft or unpublish).',
  })
  @ApiOkResponse({ type: PostDto })
  @ApiStandardErrors(400, 401, 403, 404)
  update(@Param('id') id: string, @Body() dto: UpdatePostDto, @CurrentUser() user: AuthUser) {
    return this.posts.update(id, user, dto);
  }

  @Delete(':id')
  @Roles(Role.USER)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'BLG-04: Delete my post',
    description: 'Only the author. Its comments, likes and image files are deleted with it.',
  })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiStandardErrors(400, 401, 403, 404)
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.posts.remove(id, user);
  }
}
