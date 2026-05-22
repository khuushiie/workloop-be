import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

/**
 * @deprecated This schema is deprecated. Use SetScore instead for set-based KPI scoring.
 * This is kept for data migration purposes only.
 */
export type KpiScoreDocument = KpiScore & Document;

@Schema({ timestamps: true })
export class KpiScore {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "Kpi", required: true })
  kpiId: Types.ObjectId;

  @Prop({ required: true })
  periodStartDate: Date;

  @Prop({ required: true, enum: ["DAILY", "WEEKLY", "MONTHLY"] })
  periodType: "DAILY" | "WEEKLY" | "MONTHLY";

  @Prop({ required: true })
  pointsAwarded: number;

  @Prop({ required: true })
  maxPointsUsed: number;

  @Prop()
  comment?: string;

  @Prop()
  evidenceUrl?: string;

  @Prop()
  scoredBy?: string;
}

export const KpiScoreSchema = SchemaFactory.createForClass(KpiScore);
KpiScoreSchema.index(
  { userId: 1, kpiId: 1, periodStartDate: 1, periodType: 1 },
  { unique: true },
);
