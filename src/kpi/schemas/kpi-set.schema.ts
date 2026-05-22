import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Types } from "mongoose";

export type KpiSetDocument = KpiSet & Document;
export enum TimeLineType {
  WEEKLY = "WEEKLY",
  MONTHLY = "MONTHLY",
  YEARLY = "YEARLY",
}

@Schema({ timestamps: true })
export class KpiSet {
  @Prop({ required: true, unique: true })
  code: string;

  @Prop({ required: true })
  name: string;

  @Prop()
  description?: string;

  @Prop({ required: true, enum: TimeLineType })
  timeline: TimeLineType;

  @Prop({ type: [Types.ObjectId], ref: "Kpi", required: true })
  kpis: Types.ObjectId[];

  @Prop({ default: 1 })
  points: number;

  @Prop({ default: true })
  isActive: boolean;

  @Prop({ min: 1 })
  minKpisToComplete?: number; // Optional: defaults to all KPIs must be completed
}

export const KpiSetSchema = SchemaFactory.createForClass(KpiSet);
KpiSetSchema.index({ code: 1 }, { unique: true });

// Validation: Allow 1-20 KPIs per set, any timeline type
KpiSetSchema.pre("save", function (next) {
  if (this.kpis.length < 1) {
    next(new Error("Set must have at least 1 KPI"));
  } else if (this.kpis.length > 20) {
    next(new Error("Set cannot have more than 20 KPIs"));
  } else {
    next();
  }
});
