import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Types } from "mongoose";
import { KpiApprovalStatus } from "../enums/kpi-scoring-status.enum";

export type SetScoreDocument = SetScore & Document;

export interface KpiCompletionData {
  isCompleted: boolean;
  comment?: string; // Optional per-KPI comment/note
}

@Schema({ timestamps: true })
export class SetScore {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "KpiSet", required: true })
  setId: Types.ObjectId;

  @Prop({
    type: Map,
    of: {
      isCompleted: { type: Boolean, default: false },
      comment: { type: String },
    },
    default: {},
  })
  kpiCompletionStatus: Map<string, KpiCompletionData>;

  @Prop({ default: 0 })
  pointsEarned: number;

  @Prop({ type: String })
  period: string;

  @Prop({ type: String, required: true })
  comment: string;

  @Prop({ required: true })
  periodStart: Date;

  @Prop({ required: true })
  periodEnd: Date;

  @Prop()
  scoredAt: Date;

  @Prop({ type: Types.ObjectId, ref: "User" })
  scoredBy?: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(KpiApprovalStatus),
    default: undefined,
  })
  approvalStatus?: KpiApprovalStatus;

  @Prop({ type: Types.ObjectId, ref: "User" })
  pendingAtL2?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "User" })
  approvedBy?: Types.ObjectId;

  @Prop({ type: String })
  approverComment?: string;

  @Prop({
    type: Map,
    of: {
      isCompleted: { type: Boolean, default: false },
      comment: { type: String },
    },
  })
  updatedScores?: Map<string, KpiCompletionData>;
}

export const SetScoreSchema = SchemaFactory.createForClass(SetScore);

SetScoreSchema.index({ userId: 1, setId: 1, periodStart: 1 });
SetScoreSchema.index({ userId: 1, periodStart: -1 });
