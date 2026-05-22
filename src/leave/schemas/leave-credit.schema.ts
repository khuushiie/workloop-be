import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type LeaveCreditDocument = LeaveCredit & Document;

@Schema({ timestamps: true })
export class LeaveCredit {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  userName: string;

  @Prop({ required: true })
  leaveType: string;

  @Prop({ required: true })
  credited: number;

  @Prop({ required: true })
  creditedOn: Date;

  @Prop({ required: true })
  month: number;

  @Prop({ required: true })
  year: number;
}

export const LeaveCreditSchema = SchemaFactory.createForClass(LeaveCredit);
