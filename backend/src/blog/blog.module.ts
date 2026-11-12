// Owner: Member 8. Registers this module's schemas, controllers and services.
// Exporting MongooseModule lets other modules inject these models (see docs/data-model.md, section 5).
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AccountsModule } from '../accounts/accounts.module';
import { Itinerary, ItinerarySchema } from '../itineraries/schemas/itinerary.schema';
import { ModerationModule } from '../moderation/moderation.module';
import { UploadsModule } from '../uploads/uploads.module';
import { CommentModeration, PostModeration } from './blog-moderation';
import { AuthorsService } from './authors.service';
import { AuthorsController, TagsController } from './discovery.controller';
import { CommentsController, LikesController } from './comments.controller';
import { CommentsService } from './comments.service';
import { LikesService } from './likes.service';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';
import { Post, PostSchema } from './schemas/post.schema';
import { Comment, CommentSchema } from './schemas/comment.schema';
import { Like, LikeSchema } from './schemas/like.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Post.name, schema: PostSchema },
      { name: Comment.name, schema: CommentSchema },
      { name: Like.name, schema: LikeSchema },
      // Read-only: public itineraries on the author page (BLG-12). Member 7 owns this collection.
      { name: Itinerary.name, schema: ItinerarySchema },
    ]),
    AccountsModule, // the User model: author names and deactivated accounts (A-50)
    UploadsModule,
    ModerationModule, // registers the POST and COMMENT moderation handlers; closes reports on delete
  ],
  controllers: [PostsController, CommentsController, LikesController, TagsController, AuthorsController],
  providers: [PostsService, CommentsService, LikesService, AuthorsService, PostModeration, CommentModeration],
  exports: [MongooseModule, PostsService, CommentsService],
})
export class BlogModule {}
