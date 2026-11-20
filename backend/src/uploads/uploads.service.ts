/// <reference types="multer" />
// Owner: Member 1. GEN-08, A-13, A-55. Validates and stores uploaded images; owners embed the result
// as an ImageRef in their own document (Post.images, Activity.images, Hotel.images, Airline.logo).
//
//   @Post(':id/images')
//   @UseInterceptors(ImageUploadInterceptor)
//   @ApiImageUpload()
//   async addImage(@Param('id') id: string, @UploadedFile() file?: Express.Multer.File) {
//     const post = await this.findOwnPost(id, user);
//     this.uploads.assertImageCapacity(post.images.length, MAX_IMAGES_PER_ENTITY, 'post');
//     const image = await this.uploads.saveImage(file);
//     post.images.push(image);
//     await post.save();
//   }
import { BadRequestException, ConflictException, Injectable, PayloadTooLargeException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { MAX_IMAGE_BYTES } from '../common/constants';
import { AppEnv } from '../config/env.validation';

/** Public URL prefix of stored images (served by configureApp, outside /api). */
export const UPLOADS_URL_PREFIX = '/uploads';

/** The fields of an ImageRef that the owner stores (its _id and uploadedAt are added by Mongoose). */
export interface StoredImage {
  url: string;
  mimeType: 'image/jpeg' | 'image/png';
  sizeBytes: number;
  originalName: string;
}

const SIGNATURES: { mimeType: StoredImage['mimeType']; extension: string; bytes: number[] }[] = [
  { mimeType: 'image/jpeg', extension: 'jpg', bytes: [0xff, 0xd8, 0xff] },
  { mimeType: 'image/png', extension: 'png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
];
const STORED_NAME = /^[0-9a-f-]{36}\.(jpg|png)$/;

/** The real type of the file from its first bytes, regardless of its name or declared MIME type. */
export function detectImageType(buffer: Buffer): (typeof SIGNATURES)[number] | undefined {
  return SIGNATURES.find((s) => buffer.length >= s.bytes.length && s.bytes.every((b, i) => buffer[i] === b));
}

export function resolveUploadDir(uploadDir: string): string {
  return resolve(process.cwd(), uploadDir);
}

@Injectable()
export class UploadsService {
  private readonly dir: string;

  constructor(config: ConfigService<AppEnv, true>) {
    this.dir = resolveUploadDir(config.get('UPLOAD_DIR', { infer: true }));
  }

  /** Validates (GEN-08: JPG or PNG by MIME type AND file signature, max 5 MB) and stores the image. */
  async saveImage(file: Express.Multer.File | undefined): Promise<StoredImage> {
    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException({
        code: 'IMAGE_REQUIRED',
        message: 'Attach one image in the "image" form field',
        details: [{ field: 'image', messages: ['an image file is required'] }],
      });
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new PayloadTooLargeException({ code: 'IMAGE_TOO_LARGE', message: 'Images can be at most 5 MB (GEN-08)' });
    }
    const detected = detectImageType(file.buffer);
    if (!detected || detected.mimeType !== file.mimetype) {
      throw new BadRequestException({
        code: 'INVALID_IMAGE_TYPE',
        message: 'Only JPG and PNG images are accepted (GEN-08)',
        details: [{ field: 'image', messages: ['the file must be a real JPG or PNG image'] }],
      });
    }

    const storedName = `${randomUUID()}.${detected.extension}`;
    await mkdir(this.dir, { recursive: true });
    await writeFile(join(this.dir, storedName), file.buffer);
    return {
      url: `${UPLOADS_URL_PREFIX}/${storedName}`,
      mimeType: detected.mimeType,
      sizeBytes: file.size,
      originalName: basename(file.originalname || 'image').slice(0, 200),
    };
  }

  /** Removes a stored image file when its ImageRef is removed. A missing file is not an error. */
  async deleteImageFile(url: string): Promise<void> {
    const name = url.startsWith(`${UPLOADS_URL_PREFIX}/`) ? url.slice(UPLOADS_URL_PREFIX.length + 1) : '';
    if (!STORED_NAME.test(name)) return; // never touch anything that isn't one of our stored files
    await unlink(join(this.dir, name)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }

  /** GEN-08: at most `max` images per entity (5 per post, activity or hotel; 1 airline logo). */
  assertImageCapacity(currentCount: number, max: number, entity: string): void {
    if (currentCount >= max) {
      throw new ConflictException({
        code: 'IMAGE_LIMIT_REACHED',
        message: `A ${entity} can have at most ${max} image${max === 1 ? '' : 's'} (GEN-08). Remove one first.`,
      });
    }
  }
}
