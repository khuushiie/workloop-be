import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import {
  ApprovalRequestType,
  WorkflowDecision,
  WorkflowRole,
  WorkflowStatusCode,
} from "../../common/enum/workflow.enum";
import { ApprovalInstance } from "./approval-instance.schema";
import { User } from "../../users/schemas/user.schema";

export type ApprovalActionDocument = ApprovalAction & Document;

@Schema({ timestamps: true, collection: "approval_actions" })
export class ApprovalAction {
  @Prop({
    type: Types.ObjectId,
    ref: ApprovalInstance.name,
    required: true,
  })
  approvalInstanceId: Types.ObjectId;

  @Prop({ required: true, enum: Object.values(ApprovalRequestType) })
  requestType: ApprovalRequestType;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  requestId: Types.ObjectId;

  @Prop({ required: true })
  stepSequence: number;

  @Prop({
    required: true,
    enum: Object.values(WorkflowRole),
  })
  actorRole: WorkflowRole;

  @Prop({ type: Types.ObjectId, ref: User.name, required: true })
  actorId: Types.ObjectId;

  @Prop({ required: true })
  actorName: string;

  @Prop({
    required: true,
    enum: Object.values(WorkflowDecision),
  })
  decision: WorkflowDecision;

  @Prop({
    required: true,
    enum: Object.values(WorkflowStatusCode),
  })
  statusAfter: WorkflowStatusCode;

  @Prop({ default: null })
  remarks?: string | null;

  @Prop({ default: false })
  overridden: boolean;
}

export const ApprovalActionSchema =
  SchemaFactory.createForClass(ApprovalAction);
