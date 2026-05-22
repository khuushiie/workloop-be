import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import {
  BankDetailsSchemaV2,
  BankDetailsV2,
  EducationSchemaV2,
  EducationV2,
  EmergencyContactSchemaV2,
  EmergencyContactV2,
  EmploymentInfoSchemaV2,
  EmploymentInfoV2,
  PreviousEmploymentSchemaV2,
  PreviousEmploymentV2,
  SalaryStructureSchemaV2,
  SalaryStructureV2,
  UserAddressSchemaV2,
  UserAddressV2,
  UserProfileSchemaV2,
  UserProfileV2,
  UserSchemaV2,
  UserV2,
} from './schemas';
import { RoleSchemaV2, RoleV2 } from '../rbac/schemas';
import { MasterConfigModuleV2 } from '../master-config';
import { LeaveModuleV2 } from '../leave/leave.module.v2';
import { TimesheetModuleV2 } from '../timesheet/timesheet.module.v2';
import { AttendanceModuleV2 } from '../attendance/attendance.module.v2';
import { FilesModuleV2 } from '../files/files.module.v2';
import { RbacModuleV2 } from '../rbac/rbac.module.v2';
import { OrganizationModuleV2 } from '../organization/organization.module.v2';
import { BillingModuleV2 } from '../billing/billing.module.v2';
import { EmailModuleV2 } from '../email/email.module.v2';
import { UsersRepositoryV2 } from './users.repository.v2';
import { UsersControllerV2 } from './users.controller.v2';
import { UsersServiceV2 } from './users.service.v2';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: UserV2.name, schema: UserSchemaV2 },
      { name: UserProfileV2.name, schema: UserProfileSchemaV2 },
      { name: UserAddressV2.name, schema: UserAddressSchemaV2 },
      { name: EmergencyContactV2.name, schema: EmergencyContactSchemaV2 },
      { name: BankDetailsV2.name, schema: BankDetailsSchemaV2 },
      { name: EmploymentInfoV2.name, schema: EmploymentInfoSchemaV2 },
      { name: SalaryStructureV2.name, schema: SalaryStructureSchemaV2 },
      { name: EducationV2.name, schema: EducationSchemaV2 },
      { name: PreviousEmploymentV2.name, schema: PreviousEmploymentSchemaV2 },
      { name: RoleV2.name, schema: RoleSchemaV2 },
    ]),
    forwardRef(() => MasterConfigModuleV2),
    forwardRef(() => LeaveModuleV2),
    forwardRef(() => TimesheetModuleV2),
    forwardRef(() => AttendanceModuleV2),
    forwardRef(() => RbacModuleV2),
    forwardRef(() => OrganizationModuleV2),
    forwardRef(() => BillingModuleV2),
    forwardRef(() => EmailModuleV2),
    FilesModuleV2,
  ],
  controllers: [UsersControllerV2],
  providers: [UsersRepositoryV2, UsersServiceV2],
  exports: [MongooseModule, UsersRepositoryV2, UsersServiceV2],
})
export class UsersModuleV2 {}
