import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";
import { WorkflowStatusCode } from "../../common/enum/workflow.enum";
// leave types are dynamic; no static enum import

export type LeaveRequestDocument = LeaveRequest & Document;

@Schema({ timestamps: true })
export class LeaveRequest {
  @Prop({ required: true })
  userId: string;

  @Prop({ required: true })
  userName: string;

  @Prop({ required: true })
  leaveType: string;

  @Prop({ required: true })
  startDate: string;

  @Prop({ required: true })
  endDate: string;

  @Prop({ required: true })
  days: number;

  @Prop({ required: true })
  reason: string;

  @Prop({ default: false })
  isHalfDay: boolean;

  @Prop({
    required: true,
    enum: Object.values(WorkflowStatusCode),
    default: WorkflowStatusCode.PENDING_L1,
  })
  status: WorkflowStatusCode;

  @Prop({ required: true })
  appliedDate: string;

  @Prop()
  approvedBy?: string;

  @Prop()
  approvedDate?: string;

  @Prop()
  rejectionReason?: string;

  @Prop()
  cancelledBy?: string;

  @Prop()
  cancelledDate?: string;

  @Prop()
  department?: string;

  @Prop()
  manager?: string;

  @Prop()
  currentApproverId?: string;
}

export const LeaveRequestSchema = SchemaFactory.createForClass(LeaveRequest);
