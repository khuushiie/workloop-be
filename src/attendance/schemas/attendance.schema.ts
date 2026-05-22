import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type AttendanceDocument = Attendance & Document;

export enum AttendanceStatus {
  PRESENT = "present",
  HALF_DAY = "half_day",
  ABSENT = "absent",
  LEAVE = "leave",
  LATE = "late",
}

export enum BreakType {
  LUNCH = "lunch",
  TEA = "tea",
  PERSONAL = "personal",
}

@Schema({ timestamps: true })
export class Break {
  @Prop({ required: true, enum: BreakType })
  type: BreakType;

  @Prop({ required: true })
  startTime: Date;

  @Prop()
  endTime?: Date;

  @Prop()
  duration?: number; // in minutes

  @Prop({ default: false })
  isActive: boolean;

  @Prop()
  notes?: string;
}

@Schema({ timestamps: true })
export class Attendance {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  date: Date;

  @Prop({ required: true })
  checkInTime: Date;

  @Prop()
  checkOutTime?: Date;

  @Prop({
    required: true,
    enum: AttendanceStatus,
    default: AttendanceStatus.PRESENT,
  })
  status: AttendanceStatus;

  @Prop({
    type: {
      latitude: { type: Number, required: true },
      longitude: { type: Number, required: true },
    },
    required: true,
  })
  checkInLocation: {
    latitude: number;
    longitude: number;
  };

  @Prop({
    type: {
      latitude: { type: Number },
      longitude: { type: Number },
    },
  })
  checkOutLocation?: {
    latitude: number;
    longitude: number;
  };

  @Prop({ type: [Break], default: [] })
  breaks: Break[];

  @Prop()
  totalWorkHours?: number; // in hours

  @Prop()
  totalBreakHours?: number; // in hours

  @Prop()
  netWorkHours?: number; // totalWorkHours - totalBreakHours

  @Prop({ default: false })
  isHalfDay: boolean;

  @Prop({ default: false })
  isRegularized: boolean;

  @Prop()
  regularizationId?: string;

  @Prop()
  notes?: string;

  @Prop({ type: Types.ObjectId, ref: "User" })
  approvedBy?: Types.ObjectId;

  @Prop()
  approvedAt?: Date;

  @Prop({ default: false })
  isApproved: boolean;
}

export const AttendanceSchema = SchemaFactory.createForClass(Attendance);

// Index for efficient queries
AttendanceSchema.index({ userId: 1, date: 1 }, { unique: true });
AttendanceSchema.index({ date: 1 });
AttendanceSchema.index({ status: 1 });
