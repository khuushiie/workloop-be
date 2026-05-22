import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { EmployeesService } from "./employees.service";
import { EmployeesController } from "./employees.controller";
import { User, UserSchema } from "../users/schemas/user.schema";
import {
  Attendance,
  AttendanceSchema,
} from "../attendance/schemas/attendance.schema";
import { ValidationService } from "../common/services/validation.service";
import { RbacModule } from "../rbac/rbac.module";
import { Education, EducationSchema } from "../users/schemas/educationDetails.schema";
import { Employment, EmploymentSchema } from "../users/schemas/previousEmployment.schema";
import { FiltersModule } from "src/filters/filters.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Attendance.name, schema: AttendanceSchema },
      { name: Education.name, schema: EducationSchema },
      { name: Employment.name, schema: EmploymentSchema },
    ]),
    RbacModule,
    FiltersModule,
  ],
  controllers: [EmployeesController],
  providers: [EmployeesService, ValidationService],
  exports: [EmployeesService],
})
export class EmployeesModule {}
