import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { WorkflowController } from "./workflow.controller";
import { WorkflowService } from "./workflow.service";
import {
  WorkflowDefinition,
  WorkflowDefinitionSchema,
} from "./schemas/workflow-definition.schema";
import {
  ApprovalInstance,
  ApprovalInstanceSchema,
} from "./schemas/approval-instance.schema";
import {
  ApprovalAction,
  ApprovalActionSchema,
} from "./schemas/approval-action.schema";
import { WorkflowResolver } from "./workflow.resolver";
import { User, UserSchema } from "../users/schemas/user.schema";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WorkflowDefinition.name, schema: WorkflowDefinitionSchema },
      { name: ApprovalInstance.name, schema: ApprovalInstanceSchema },
      { name: ApprovalAction.name, schema: ApprovalActionSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  controllers: [WorkflowController],
  providers: [WorkflowService, WorkflowResolver],
  exports: [WorkflowService],
})
export class WorkflowModule {}
