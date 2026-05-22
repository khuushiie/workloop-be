import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import { WorkflowStatusCode } from "../../common/enum/workflow.enum";

export type AttendanceRegularizationDocument = AttendanceRegularization &
  Document;

export enum RegularizationType {
  FORGOT_CHECKIN = "forgot_checkin",
  LATE_CHECKIN = "late_checkin",
  FORGOT_CHECKOUT = "forgot_checkout",
  EARLY_CHECKOUT = "early_checkout",
  MISSED_BREAK = "missed_break",
  SYSTEM_ERROR = "system_error",
  OTHER = "other",
}

export const RegularizationTypeLabel: Record<RegularizationType, string> = {
  [RegularizationType.FORGOT_CHECKIN]: "Forgot To Check-In",
  [RegularizationType.LATE_CHECKIN]: "Late Check In",
  [RegularizationType.FORGOT_CHECKOUT]: "Forgot to Check-Out",
  [RegularizationType.EARLY_CHECKOUT]: "Early Check-Out",
  [RegularizationType.MISSED_BREAK]: "Missed Break",
  [RegularizationType.SYSTEM_ERROR]: "System Error",
  [RegularizationType.OTHER]: "Other",
};

@Schema({ timestamps: true })
export class AttendanceRegularization {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  userId!: Types.ObjectId;

  @Prop({ required: true })
  userName!: string;

  @Prop({ required: true })
  employeeId!: string;

  @Prop({ required: true })
  department!: string;

  @Prop({ required: true })
  date!: Date; // UTC Date object (IST midnight)

  @Prop({ required: true, enum: Object.values(RegularizationType) })
  regularizationType!: RegularizationType;

  @Prop({ required: true })
  requestedCheckInTime!: Date; // UTC Date object (full timestamp)

  @Prop({ required: true })
  requestedCheckOutTime!: Date; // UTC Date object (full timestamp)

  @Prop({ required: false })
  actualCheckInTime?: Date; // UTC Date object (what was actually recorded)

  @Prop({ required: false })
  actualCheckOutTime?: Date; // UTC Date object (what was actually recorded)

  @Prop({ required: true })
  reason!: string;

  @Prop({
    required: true,
    enum: Object.values(WorkflowStatusCode),
    default: WorkflowStatusCode.PENDING_L1,
  })
  status!: WorkflowStatusCode;

  @Prop({ required: false })
  currentApproverId?: string;

  @Prop({ required: false })
  approvedBy?: string;

  @Prop({ required: false })
  approvedDate?: Date; // UTC Date object

  @Prop()
  rejectionReason?: string;

  @Prop()
  cancelledBy?: string;

  @Prop()
  cancelledDate?: Date; // UTC Date object

  @Prop({ required: true })
  appliedDate!: Date; // UTC Date object

  @Prop()
  manager?: string;

  // Additional fields for tracking
  @Prop()
  originalAttendanceId?: string; // Reference to original attendance record if exists

  @Prop({ default: false })
  attendanceUpdated!: boolean; // Flag to track if attendance was updated after approval
}

export const AttendanceRegularizationSchema = SchemaFactory.createForClass(
  AttendanceRegularization,
);
