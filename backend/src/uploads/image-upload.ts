// Owner: Member 1. GEN-08. The interceptor and Swagger decorator for one image in the "image" field.
// Multer keeps the file in memory (max 5 MB, one file); UploadsService.saveImage() validates and stores it.
import { applyDecorators, CallHandler, ExecutionContext, Injectable, PayloadTooLargeException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import { Observable } from 'rxjs';
import { MAX_IMAGE_BYTES } from '../common/constants';

export const IMAGE_FIELD = 'image';

const MulterImageInterceptor = FileInterceptor(IMAGE_FIELD, { limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } });

/** Use with @UseInterceptors(ImageUploadInterceptor) and @UploadedFile() file?: Express.Multer.File. */
@Injectable()
export class ImageUploadInterceptor extends MulterImageInterceptor {
  override async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    try {
      return await super.intercept(context, next);
    } catch (error) {
      if (error instanceof PayloadTooLargeException) {
        throw new PayloadTooLargeException({ code: 'IMAGE_TOO_LARGE', message: 'Images can be at most 5 MB (GEN-08)' });
      }
      throw error;
    }
  }
}

/** Swagger: a multipart form with one binary "image" field, so the upload can be tried from Swagger UI. */
export function ApiImageUpload() {
  return applyDecorators(
    ApiConsumes('multipart/form-data'),
    ApiBody({
      description: 'One JPG or PNG image, at most 5 MB (GEN-08).',
      schema: {
        type: 'object',
        required: [IMAGE_FIELD],
        properties: { [IMAGE_FIELD]: { type: 'string', format: 'binary' } },
      },
    }),
  );
}
