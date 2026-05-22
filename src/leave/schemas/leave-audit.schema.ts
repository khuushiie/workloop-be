import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export type LeaveAuditDocument = LeaveAudit & Document;

@Schema({ timestamps: true })
export class LeaveAudit {
  @Prop({ required: true })
  userId: string;

  @Prop({ required: true })
  leaveRequestId: string;

  @Prop({ required: true, enum: ["pullback"] })
  action: "pullback";

  @Prop({ required: true })
  actionBy: string;

  @Prop({ required: true })
  actionDate: string;

  @Prop()
  note?: string;
}

export const LeaveAuditSchema = SchemaFactory.createForClass(LeaveAudit);
