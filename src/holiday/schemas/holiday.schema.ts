import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export type HolidayDocument = Holiday & Document;

@Schema({ timestamps: true })
export class Holiday {
  @Prop({ required: true })
  name!: string;

  @Prop({ required: true })
  date!: Date;

  @Prop({ required: true })
  year!: number;

  @Prop({ required: true, default: true })
  isMandatory!: boolean;

  @Prop()
  description?: string;
}

export const HolidaySchema = SchemaFactory.createForClass(Holiday);
