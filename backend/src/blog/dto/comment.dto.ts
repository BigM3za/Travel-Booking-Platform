// Owner: Member 8. Request and response shapes for comments (BLG-05, BLG-07) and likes (BLG-06).
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { LIMITS } from '../../common/constants';
import { PostAuthorDto } from './post.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** BLG-05, BLG-07: non-empty, at most 500 characters (after trimming). */
export class CommentBodyDto {
  @ApiProperty({ example: 'Great tips, thanks for sharing!', maxLength: LIMITS.commentMax })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(LIMITS.commentMax)
  body: string;
}

export class CommentDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60aaa' })
  _id: string;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60123' })
  postId: string;

  @ApiProperty({ type: PostAuthorDto })
  author: PostAuthorDto;

  @ApiProperty({ example: 'Great tips, thanks for sharing!' })
  body: string;

  @ApiProperty({ example: false })
  isHidden: boolean;

  @ApiProperty({ example: '2026-11-12T11:00:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2026-11-12T11:00:00.000Z' })
  updatedAt: Date;
}

export class LikeStatusDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60123' })
  postId: string;

  @ApiProperty({ example: true, description: 'Whether you like the post now.' })
  liked: boolean;

  @ApiProperty({ example: 5, description: "The post's like count after this action." })
  likeCount: number;
}
