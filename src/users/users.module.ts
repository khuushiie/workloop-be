import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { UsersController } from "./users.controller";
import { UsersService } from "./users.service";
import { User, UserSchema } from "./schemas/user.schema";
import { UsersRepository } from "./users.repository";
import { Education, EducationSchema } from "./schemas/educationDetails.schema";
import {
  Employment,
  EmploymentSchema,
} from "./schemas/previousEmployment.schema";
import {
  Attendance,
  AttendanceSchema,
} from "src/attendance/schemas/attendance.schema";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Attendance.name, schema: AttendanceSchema },
      { name: Education.name, schema: EducationSchema },
      { name: Employment.name, schema: EmploymentSchema },
    ]),
  ],
  controllers: [UsersController],
  providers: [UsersService, UsersRepository],
  exports: [UsersService, UsersRepository],
})
export class UsersModule {}
