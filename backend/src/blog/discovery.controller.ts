// Owner: Member 8. BLG-08 (posts of a tag) and BLG-12 (author page): public pages for guests and users.
import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { Public } from '../common/decorators/public.decorator';
import { ApiPaginatedResponse, ApiStandardErrors } from '../common/swagger/decorators';
import { AuthorsService } from './authors.service';
import { AuthorPageDto, PostSummaryDto, TagParamDto, TagPostsQueryDto } from './dto/post.dto';
import { PostsService } from './posts.service';

@ApiTags('Blog: Tags')
@Controller('tags')
export class TagsController {
  constructor(private readonly posts: PostsService) {}

  @Get(':tag/posts')
  @Public()
  @ApiOperation({
    summary: 'BLG-08: List the published posts with a tag',
    description: 'What a click on a tag shows. The tag is matched case-insensitively. No match gives items: [].',
  })
  @ApiPaginatedResponse(PostSummaryDto)
  @ApiStandardErrors(400)
  list(@Param() { tag }: TagParamDto, @Query() query: TagPostsQueryDto) {
    return this.posts.listByTag(tag, query);
  }
}

@ApiTags('Blog: Authors')
@Controller('authors')
export class AuthorsController {
  constructor(private readonly authors: AuthorsService) {}

  @Get(':id')
  @Public()
  @ApiOperation({
    summary: 'BLG-12: Public author page',
    description:
      "The author's name, join date, published posts (paginated with page and limit) and public itineraries. " +
      'Deactivated accounts have no page (A-50).',
  })
  @ApiOkResponse({ type: AuthorPageDto })
  @ApiStandardErrors(400, 404)
  get(@Param('id') id: string, @Query() query: ListQueryDto) {
    return this.authors.getAuthorPage(id, query);
  }
}
