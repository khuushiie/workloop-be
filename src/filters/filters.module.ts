import { Module } from "@nestjs/common";
import { FiltersService } from "./filters.service";
import { FiltersController } from "./filters.controller";
import { Filters, FiltersSchema } from "./schemas/filter.schema";
import { User, UserSchema } from "../users/schemas/user.schema";
import {
  LeaveRequest,
  LeaveRequestSchema,
} from "../leave/schemas/leave-request.schema";
import {
  AttendanceRegularization,
  AttendanceRegularizationSchema,
} from "../attendance/schemas/attendance-regularization.schema";
import {
  Timesheet,
  TimesheetSchema,
} from "../timesheet/schemas/timesheet.schema";
import { MongooseModule } from "@nestjs/mongoose";
import { RbacModule } from "../rbac/rbac.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Filters.name, schema: FiltersSchema },
      { name: User.name, schema: UserSchema },
      { name: LeaveRequest.name, schema: LeaveRequestSchema },
      {
        name: AttendanceRegularization.name,
        schema: AttendanceRegularizationSchema,
      },
      { name: Timesheet.name, schema: TimesheetSchema },
    ]),
    RbacModule,
  ],
  controllers: [FiltersController],
  providers: [FiltersService],
  exports: [MongooseModule, FiltersService],
})
export class FiltersModule {}
