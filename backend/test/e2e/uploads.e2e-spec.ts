/// <reference types="multer" />
// GEN-08: image upload validation, through a test-only controller that uses the shared pieces exactly
// like an owner's image endpoint would (copy this pattern for POST /api/posts/:id/images and the like).
import { Controller, Module, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ApiImageUpload, ImageUploadInterceptor } from '../../src/uploads/image-upload';
import { UploadsModule } from '../../src/uploads/uploads.module';
import { StoredImage, UploadsService } from '../../src/uploads/uploads.service';
import { createTestApp, TestApp } from '../utils/test-app';

@Controller('test-uploads')
class TestUploadsController {
  constructor(private readonly uploads: UploadsService) {}

  @Post()
  @UseInterceptors(ImageUploadInterceptor)
  @ApiImageUpload()
  upload(@UploadedFile() file: Express.Multer.File | undefined, @Query('current') current?: string): Promise<StoredImage> {
    this.uploads.assertImageCapacity(Number(current ?? 0), 5, 'post');
    return this.uploads.saveImage(file);
  }
}

@Module({ imports: [UploadsModule], controllers: [TestUploadsController] })
class TestUploadsModule {}

// A real 1x1 PNG, and bytes that start like a JPEG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
const PDF = Buffer.from('%PDF-1.4 not really an image');

describe('Image uploads (GEN-08)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ imports: [TestUploadsModule], fakeAuth: true });
  });

  afterAll(async () => {
    await t.close();
  });

  it('stores a PNG under a random name and serves it by URL', async () => {
    const res = await t.http
      .post('/api/test-uploads')
      .attach('image', PNG, { filename: 'beach.png', contentType: 'image/png' })
      .expect(201);
    expect(res.body).toEqual({
      url: expect.stringMatching(/^\/uploads\/[0-9a-f-]{36}\.png$/),
      mimeType: 'image/png',
      sizeBytes: PNG.length,
      originalName: 'beach.png',
    });

    const served = await t.http.get(res.body.url).expect(200);
    expect(served.headers['content-type']).toBe('image/png');
    expect(served.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(Buffer.compare(served.body as Buffer, PNG)).toBe(0);
  });

  it('accepts a JPEG', async () => {
    const res = await t.http
      .post('/api/test-uploads')
      .attach('image', JPEG, { filename: 'pyramids.jpg', contentType: 'image/jpeg' })
      .expect(201);
    expect(res.body.url).toMatch(/\.jpg$/);
  });

  it('rejects a file that is not really an image, whatever its name says (signature check)', async () => {
    const res = await t.http
      .post('/api/test-uploads')
      .attach('image', PDF, { filename: 'fake.png', contentType: 'image/png' })
      .expect(400);
    expect(res.body).toMatchObject({ code: 'INVALID_IMAGE_TYPE', details: [{ field: 'image' }] });
  });

  it('rejects other image types such as GIF', async () => {
    const res = await t.http
      .post('/api/test-uploads')
      .attach('image', PNG, { filename: 'anim.gif', contentType: 'image/gif' })
      .expect(400);
    expect(res.body.code).toBe('INVALID_IMAGE_TYPE');
  });

  it('rejects images over 5 MB with 413', async () => {
    const big = Buffer.concat([PNG.subarray(0, 8), Buffer.alloc(5 * 1024 * 1024)]);
    const res = await t.http
      .post('/api/test-uploads')
      .attach('image', big, { filename: 'huge.png', contentType: 'image/png' })
      .expect(413);
    expect(res.body).toMatchObject({ statusCode: 413, code: 'IMAGE_TOO_LARGE' });
  });

  it('requires a file', async () => {
    const res = await t.http.post('/api/test-uploads').field('note', 'no file').expect(400);
    expect(res.body.code).toBe('IMAGE_REQUIRED');
  });

  it('enforces the per-entity limit (5 per post, activity or hotel)', async () => {
    const res = await t.http
      .post('/api/test-uploads?current=5')
      .attach('image', PNG, { filename: 'sixth.png', contentType: 'image/png' })
      .expect(409);
    expect(res.body.code).toBe('IMAGE_LIMIT_REACHED');
  });

  it('deletes a stored file, and ignores anything that is not one of our files', async () => {
    const uploads = t.app.get(UploadsService);
    const image = await uploads.saveImage({
      buffer: PNG,
      size: PNG.length,
      mimetype: 'image/png',
      originalname: 'x.png',
    } as Express.Multer.File);
    const file = join(t.uploadDir, image.url.replace('/uploads/', ''));
    expect(existsSync(file)).toBe(true);
    await uploads.deleteImageFile(image.url);
    expect(existsSync(file)).toBe(false);
    await expect(uploads.deleteImageFile(image.url)).resolves.toBeUndefined(); // already gone
    await expect(uploads.deleteImageFile('/uploads/../../package.json')).resolves.toBeUndefined();
  });
});
