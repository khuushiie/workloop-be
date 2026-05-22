import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import { WorkflowStatusCode } from "../../common/enum/workflow.enum";

export type TimesheetDocument = Timesheet & Document;

@Schema({ timestamps: true })
export class TimesheetTask {
  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  startTime: string; // HH:MM format

  @Prop({ required: true })
  endTime: string; // HH:MM format

  @Prop({ required: true })
  hours: number;

  @Prop()
  breakMinutes?: number;

  @Prop()
  description?: string;

  @Prop()
  project?: string;
}

export const TimesheetTaskSchema = SchemaFactory.createForClass(TimesheetTask);

@Schema({ timestamps: true })
export class Timesheet {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  date: Date;

  @Prop()
  project?: string;

  @Prop({ type: [TimesheetTaskSchema], required: true })
  tasks: TimesheetTask[];

  @Prop({ required: true })
  totalHours: number;

  @Prop({
    type: String,
    enum: [
      "draft",
      "submitted",
      "approved",
      "rejected",
      ...Object.values(WorkflowStatusCode),
    ],
    default: "draft",
  })
  status: string | WorkflowStatusCode;

  @Prop()
  statusLabel?: string;

  @Prop()
  currentApproverId?: string;

  @Prop()
  currentApproverName?: string;

  @Prop()
  notes?: string;

  @Prop({ type: Types.ObjectId, ref: "User" })
  approvedBy?: Types.ObjectId;

  @Prop()
  approvedAt?: Date;

  @Prop()
  rejectedReason?: string;
}

export const TimesheetSchema = SchemaFactory.createForClass(Timesheet);
