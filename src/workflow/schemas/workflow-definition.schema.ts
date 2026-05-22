import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";
import {
  ApprovalRequestType,
  WorkflowRole,
} from "../../common/enum/workflow.enum";

export type WorkflowDefinitionDocument = WorkflowDefinition & Document;

@Schema({ _id: false })
export class WorkflowStepDefinition {
  @Prop({ required: true })
  sequence: number;

  @Prop({
    required: true,
    enum: Object.values(WorkflowRole),
  })
  role: WorkflowRole;

  @Prop({ default: false })
  isOptional: boolean;

  @Prop({
    enum: Object.values(WorkflowRole),
    required: false,
  })
  fallbackRole?: WorkflowRole;

  @Prop({ type: Object, default: {} })
  metadata?: Record<string, unknown>;
}

export const WorkflowStepDefinitionSchema = SchemaFactory.createForClass(
  WorkflowStepDefinition,
);

@Schema({ timestamps: true, collection: "workflow_definitions" })
export class WorkflowDefinition {
  @Prop({
    required: true,
    enum: Object.values(ApprovalRequestType),
    unique: true,
  })
  requestType: ApprovalRequestType;

  @Prop({ default: true })
  isActive: boolean;

  @Prop({ type: [WorkflowStepDefinitionSchema], default: [] })
  steps: WorkflowStepDefinition[];

  @Prop({ type: Object, default: {} })
  metadata?: Record<string, unknown>;
}

export const WorkflowDefinitionSchema =
  SchemaFactory.createForClass(WorkflowDefinition);
