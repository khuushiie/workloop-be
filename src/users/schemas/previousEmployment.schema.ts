import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Schema as MongooseSchema } from "mongoose";

export type EmploymentDocument = Employment & Document;

@Schema({
  timestamps: true,
  collection: "previous_employment_details",
})
export class Employment {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: "User", required: true })
  user: MongooseSchema.Types.ObjectId;

  @Prop({ required: false })
  employerName: string;

  @Prop({ required: false })
  designation: string;

  @Prop({ required: false })
  startDate: string;

  @Prop({ required: false })
  endDate: string;

  @Prop({ required: false })
  annualCTC: number;

  @Prop({ required: false })
  breakReason: string;
}

export const EmploymentSchema = SchemaFactory.createForClass(Employment);
