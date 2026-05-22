import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { EmployeeSelfService } from "./employee-service.service";
import { EmployeeSelfServiceController } from "./employee-service.controller";
import { CompOff, CompOffSchema } from "./schemas/comp-off-request.schema";
import { LeaveModule } from "../leave/leave.module";
import {
  LeaveCredit,
  LeaveCreditSchema,
} from "src/leave/schemas/leave-credit.schema";
import { User, UserSchema } from "src/users/schemas/user.schema";
import { UsersModule } from "src/users/users.module";
import { RbacModule } from "src/rbac/rbac.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CompOff.name, schema: CompOffSchema },
      { name: LeaveCredit.name, schema: LeaveCreditSchema },
      { name: User.name, schema: UserSchema },
    ]),
    LeaveModule,
    UsersModule,
    RbacModule,
  ],
  controllers: [EmployeeSelfServiceController],
  providers: [EmployeeSelfService],
})
export class CompOffModule {}
