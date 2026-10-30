// Owner: Member 1. GEN-08, A-13. Import UploadsModule to use UploadsService and ImageUploadInterceptor
// in your own image endpoints (Members 3, 5, 7, 8).
import { Module } from '@nestjs/common';
import { UploadsService } from './uploads.service';

@Module({
  providers: [UploadsService],
  exports: [UploadsService],
})
export class UploadsModule {}
