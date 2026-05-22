import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { SeedService } from "./seed.service";
import { User, UserSchema } from "../users/schemas/user.schema";
import { Employee, EmployeeSchema } from "../employees/schemas/employee.schema";
import {
  LeaveCredit,
  LeaveCreditSchema,
} from "../leave/schemas/leave-credit.schema";
import {
  FeatureFlag,
  FeatureFlagSchema,
} from "../kpi/schemas/feature-flag.schema";
import { Kpi, KpiSchema } from "../kpi/schemas/kpi.schema";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Employee.name, schema: EmployeeSchema },
      { name: LeaveCredit.name, schema: LeaveCreditSchema },
      { name: FeatureFlag.name, schema: FeatureFlagSchema },
      { name: Kpi.name, schema: KpiSchema },
    ]),
  ],
  providers: [SeedService],
  exports: [SeedService],
})
export class SeedModule {}
