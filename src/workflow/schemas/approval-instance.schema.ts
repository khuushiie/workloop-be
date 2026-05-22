import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import {
  ApprovalRequestType,
  WorkflowDecision,
  WorkflowRole,
  WorkflowStatusCode,
} from "../../common/enum/workflow.enum";
import { WorkflowDefinition } from "./workflow-definition.schema";
import { User } from "../../users/schemas/user.schema";

export type ApprovalInstanceDocument = ApprovalInstance & Document;

@Schema({ _id: false })
export class ApprovalInstanceStep {
  @Prop({ required: true })
  sequence: number;

  @Prop({
    required: true,
    enum: Object.values(WorkflowRole),
  })
  role: WorkflowRole;

  @Prop({ type: Types.ObjectId, ref: User.name, required: false })
  approverId?: Types.ObjectId | null;

  @Prop({ default: null })
  approverName?: string | null;

  @Prop({
    enum: Object.values(WorkflowDecision),
    default: WorkflowDecision.PENDING,
  })
  decision: WorkflowDecision;

  @Prop({ default: null })
  decidedAt?: Date | null;

  @Prop({ default: null })
  decidedBy?: Types.ObjectId | null;

  @Prop({
    enum: Object.values(WorkflowStatusCode),
    required: false,
  })
  statusCode?: WorkflowStatusCode;
}

export const ApprovalInstanceStepSchema =
  SchemaFactory.createForClass(ApprovalInstanceStep);

@Schema({ timestamps: true, collection: "approval_instances" })
export class ApprovalInstance {
  @Prop({
    type: Types.ObjectId,
    ref: WorkflowDefinition.name,
    required: true,
  })
  workflowDefinitionId: Types.ObjectId;

  @Prop({
    required: true,
    enum: Object.values(ApprovalRequestType),
  })
  requestType: ApprovalRequestType;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  requestId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: User.name, required: true })
  employeeId: Types.ObjectId;

  @Prop({ type: [ApprovalInstanceStepSchema], default: [] })
  steps: ApprovalInstanceStep[];

  @Prop({
    required: true,
    enum: Object.values(WorkflowStatusCode),
  })
  currentStatus: WorkflowStatusCode;

  @Prop({ required: true })
  currentStatusLabel: string;

  @Prop({ default: 0 })
  currentSequence: number;

  @Prop({ type: [Types.ObjectId], ref: User.name, default: [] })
  currentApproverIds: Types.ObjectId[];

  @Prop({ default: false })
  isCompleted: boolean;

  @Prop({ default: false })
  isRejected: boolean;

  @Prop({ default: null })
  completedAt?: Date | null;

  @Prop({ default: null })
  lastActionAt?: Date | null;

  @Prop({ type: Object, default: {} })
  metadata?: Record<string, unknown>;
}

export const ApprovalInstanceSchema =
  SchemaFactory.createForClass(ApprovalInstance);
