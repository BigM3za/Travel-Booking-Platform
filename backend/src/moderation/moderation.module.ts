// Owner: Member 8. Reports (GEN-09) and admin moderation (GEN-10).
// Content modules register their ModeratableContentService with ModerationRegistry (see moderatable-content.ts);
// this module never imports them, so there is no circular dependency.
// Exporting MongooseModule lets other modules inject these models (see docs/data-model.md, section 5).
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AccountsModule } from '../accounts/accounts.module';
import { AuditModule } from '../audit/audit.module';
import { ModerationRegistry } from './moderatable-content';
import { AdminModerationController, ReportsController } from './moderation.controller';
import { ReportsService } from './reports.service';
import { Report, ReportSchema } from './schemas/report.schema';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Report.name, schema: ReportSchema }]),
    AccountsModule, // the User model (read-only): reporter names in the admin list
    AuditModule,
  ],
  controllers: [ReportsController, AdminModerationController],
  providers: [ModerationRegistry, ReportsService],
  exports: [MongooseModule, ModerationRegistry, ReportsService],
})
export class ModerationModule {}
