import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type LeaveDebitDocument = LeaveDebit & Document;

@Schema({ timestamps: true })
export class LeaveDebit {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  userName: string;

  @Prop({ required: true })
  leaveType: string;

  @Prop({ required: true })
  Debited: number;

  @Prop({ required: true })
  DebitedOn: Date;

  @Prop({ required: true })
  month: number;

  @Prop({ required: true })
  year: number;
}

export const LeaveDebitSchema = SchemaFactory.createForClass(LeaveDebit);
