import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MasterConfigSchemaV2, MasterConfigV2 } from './schemas';
import { MasterConfigServiceV2 } from './master-config.service.v2';
import { MasterConfigRepositoryV2 } from './master-config.repository.v2';
import { MasterConfigControllerV2 } from './master-config.controller.v2';
import { RbacModuleV2 } from '../rbac/rbac.module.v2';
import { EmploymentInfoSchemaV2, EmploymentInfoV2, UserSchemaV2, UserV2 } from '../users/schemas';
import {
  LeaveRequestSchemaV2,
  LeaveRequestV2,
  LeaveTransactionSchemaV2,
  LeaveTransactionV2,
} from '../leave/schemas';
import {
  AttendanceRegularizationSchemaV2,
  AttendanceRegularizationV2,
} from '../attendance/schemas';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: MasterConfigV2.name, schema: MasterConfigSchemaV2 },
      { name: UserV2.name, schema: UserSchemaV2 },
      { name: EmploymentInfoV2.name, schema: EmploymentInfoSchemaV2 },
      { name: LeaveRequestV2.name, schema: LeaveRequestSchemaV2 },
      { name: LeaveTransactionV2.name, schema: LeaveTransactionSchemaV2 },
      {
        name: AttendanceRegularizationV2.name,
        schema: AttendanceRegularizationSchemaV2,
      },
    ]),
    forwardRef(() => RbacModuleV2),
  ],
  controllers: [MasterConfigControllerV2],
  providers: [MasterConfigRepositoryV2, MasterConfigServiceV2],
  exports: [MongooseModule, MasterConfigRepositoryV2, MasterConfigServiceV2],
})
export class MasterConfigModuleV2 {}
