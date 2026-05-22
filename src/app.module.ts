import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { MongooseModule } from "@nestjs/mongoose";
import { AuthModule } from "./auth/auth.module";
import { UsersModule } from "./users/users.module";
import { EmployeesModule } from "./employees/employees.module";
import { LeaveModule } from "./leave/leave.module";
import { TimesheetModule } from "./timesheet/timesheet.module";
import { SeedModule } from "./seed/seed.module";
import { AttendanceModule } from "./attendance/attendance.module";
import { HolidayModule } from "./holiday/holiday.module";
import { PayrollModule } from "./payroll/payroll.module";
import { ReportsModule } from "./reports/reports.module";
import { KpiModule } from "./kpi/kpi.module";
import { SchedulerModule } from "./scheduler/scheduler.module";
import { CommandsModule } from "./commands/commands.module";
import { CommonModule } from "./common/common.module";
import { ValidationService } from "./common/services/validation.service";
import { User, UserSchema } from "./users/schemas/user.schema";
import { FiltersModule } from "./filters/filters.module";
import { SurveyModule } from "./survey/survey.module";
import { SurveyTemplateModule } from "./survey_template/survey_template.module";
import { SurveyResponseModule } from "./survey_response/survey_response.module";
import { RbacModule } from "./rbac/rbac.module";
import { FileModule } from "./common/file/file.module";
import { WorkflowModule } from "./workflow/workflow.module";
import { ResourceModule } from "./resource/resource.module";
import { CompOffModule } from "./employee_service/employee-service.module";

// V2 API Module
import { V2Module } from "./v2/v2.module";
import { RedisCacheModule } from "./v2/redis";
import { ScheduleModule } from "@nestjs/schedule";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ".env",
    }),
    MongooseModule.forRoot(
      process.env.MONGODB_URI || "mongodb://tsm:tsm8808@34.9.228.73:27017/hrms",
    ),
    ScheduleModule.forRoot(),
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
    CommonModule,
    AuthModule,
    UsersModule,
    EmployeesModule,
    LeaveModule,
    TimesheetModule,
    ResourceModule,
    CompOffModule,
    AttendanceModule,
    HolidayModule,
    PayrollModule,
    ReportsModule,
    FileModule,
    KpiModule,
    SchedulerModule,
    CommandsModule,
    SeedModule,
    FiltersModule,
    SurveyModule,
    SurveyTemplateModule,
    SurveyResponseModule,
    RbacModule,
    WorkflowModule,
    RedisCacheModule,

    // ============================================
    // V2 API Modules (New - /api/v2/*)
    // ============================================
    V2Module,
  ],
  providers: [ValidationService],
  exports: [ValidationService],
})
export class AppModule {}
