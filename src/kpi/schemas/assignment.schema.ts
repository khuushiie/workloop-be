import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

/**
 * @deprecated This schema is deprecated. Use SetAssignment instead for set-based KPI assignments.
 * This is kept for data migration purposes only.
 */
export type KpiAssignmentDocument = KpiAssignment & Document;

@Schema({ timestamps: true })
export class KpiAssignment {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "Kpi", required: true })
  kpiId: Types.ObjectId;

  @Prop()
  weight?: number;

  @Prop({ default: "ACTIVE" })
  status: "ACTIVE" | "INACTIVE";

  @Prop({ required: true })
  effectiveFrom: Date;

  @Prop()
  effectiveTo?: Date | null;

  @Prop()
  assignedBy?: string;

  @Prop()
  notes?: string;

  @Prop()
  removedBy?: string;

  @Prop()
  removedAt?: Date;
}

export const KpiAssignmentSchema = SchemaFactory.createForClass(KpiAssignment);
KpiAssignmentSchema.index({ userId: 1, kpiId: 1, effectiveFrom: 1 });
