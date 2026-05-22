import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  WorkflowDefinitionSchemaV2,
  WorkflowDefinitionV2,
} from './schemas/workflow-definition.schema.v2';
import {
  ApprovalInstanceSchemaV2,
  ApprovalInstanceV2,
} from './schemas/approval-instance.schema.v2';
import { ApprovalGroupSchemaV2, ApprovalGroupV2 } from './schemas/approval-group.schema.v2';
import { WorkflowRepositoryV2 } from './workflow.repository.v2';
import { WorkflowServiceV2 } from './workflow.service.v2';
import { WorkflowResolverV2 } from './workflow.resolver.v2';
import { WorkflowControllerV2 } from './workflow.controller.v2';
import { ApprovalGroupRepositoryV2 } from './approval-group.repository.v2';
import { ApprovalGroupServiceV2 } from './approval-group.service.v2';
import { ApprovalGroupControllerV2 } from './approval-group.controller.v2';
import { UsersModuleV2 } from '../users/users.module.v2';
import { RbacModuleV2 } from '../rbac/rbac.module.v2';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WorkflowDefinitionV2.name, schema: WorkflowDefinitionSchemaV2 },
      { name: ApprovalInstanceV2.name, schema: ApprovalInstanceSchemaV2 },
      { name: ApprovalGroupV2.name, schema: ApprovalGroupSchemaV2 },
    ]),
    forwardRef(() => UsersModuleV2),
    RbacModuleV2,
  ],
  controllers: [WorkflowControllerV2, ApprovalGroupControllerV2],
  providers: [
    WorkflowRepositoryV2,
    WorkflowServiceV2,
    WorkflowResolverV2,
    ApprovalGroupRepositoryV2,
    ApprovalGroupServiceV2,
  ],
  exports: [
    WorkflowServiceV2,
    WorkflowRepositoryV2,
    WorkflowResolverV2,
    ApprovalGroupRepositoryV2,
    ApprovalGroupServiceV2,
  ],
})
export class WorkflowModuleV2 {}
