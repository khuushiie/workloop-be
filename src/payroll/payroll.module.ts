import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { PayrollController } from "./payroll.controller";
import { PayrollService } from "./payroll.service";
import { Payroll, PayrollSchema } from "./schemas/payroll.schema";
import { User, UserSchema } from "../users/schemas/user.schema";
import { AttendanceModule } from "../attendance/attendance.module";
import { LeaveModule } from "../leave/leave.module";
import { RbacModule } from "../rbac/rbac.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Payroll.name, schema: PayrollSchema },
      { name: User.name, schema: UserSchema },
    ]),
    AttendanceModule,
    LeaveModule,
    RbacModule,
  ],
  controllers: [PayrollController],
  providers: [PayrollService],
  exports: [PayrollService],
})
export class PayrollModule {}
