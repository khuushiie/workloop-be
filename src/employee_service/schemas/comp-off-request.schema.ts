import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { IsOptional } from "class-validator";
import { Document, Types } from "mongoose";
import { CompOffStatusCode } from "src/common/enum/comp-off-status.enums";

export type CompOffDocument = CompOff & Document;

@Schema({ timestamps: true })
export class CompOff {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  leaveDate: string;

  @Prop()
  @IsOptional()
  isFirstHalf?: boolean;

  @Prop()
  @IsOptional()
  isSecondHalf?: boolean;

  @Prop({ required: true })
  comment: string;

  @Prop({
    required: true,
    enum: Object.values(CompOffStatusCode),
    default: CompOffStatusCode.PENDING,
  })
  status: string;

  @Prop({ type: Types.ObjectId, ref: "User", required: false })
  @IsOptional()
  actorId?: Types.ObjectId;

  @Prop()
  @IsOptional()
  approvedDate?: string;

  @Prop()
  @IsOptional()
  rejectionReason?: string;

  @Prop()
  @IsOptional()
  cancelledDate?: string;
}

export const CompOffSchema = SchemaFactory.createForClass(CompOff);
