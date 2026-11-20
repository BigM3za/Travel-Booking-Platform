// Owner: Member 1. GEN-07. Import AuditModule and inject AuditLogService to write audit entries;
// Member 2's GET /api/admin/audit-logs calls AuditLogService.list().
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLogService } from './audit-log.service';
import { AuditLog, AuditLogSchema } from './schemas/audit-log.schema';

@Module({
  imports: [MongooseModule.forFeature([{ name: AuditLog.name, schema: AuditLogSchema }])],
  providers: [AuditLogService],
  exports: [MongooseModule, AuditLogService],
})
export class AuditModule {}
