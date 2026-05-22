import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export type KpiDocument = Kpi & Document;

@Schema({ timestamps: true })
export class Kpi {
  @Prop({ required: true, unique: true })
  code: string;

  @Prop({ required: true })
  name: string;

  @Prop()
  description?: string;

  @Prop()
  info?: string;

  @Prop()
  category?: string;

  @Prop()
  unit?: string;

  // @Prop({ required: true, min: 1, max: 100 })
  // weight: number;

  @Prop({ default: true })
  isActive: boolean;

  @Prop()
  createdBy?: string;
}

export const KpiSchema = SchemaFactory.createForClass(Kpi);
KpiSchema.index({ code: 1 }, { unique: true });
