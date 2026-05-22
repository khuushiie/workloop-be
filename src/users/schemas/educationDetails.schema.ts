import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Schema as MongooseSchema } from "mongoose";

export type EducationDocument = Education & Document;

@Schema({
  timestamps: true,
  collection: "education_details",
})
export class Education {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: "User", required: true })
  user: MongooseSchema.Types.ObjectId;

  @Prop({ required: false })
  institutionName: string;

  @Prop({ required: false })
  discipline: string;

  @Prop({ required: false })
  startDate: string;

  @Prop({ required: false })
  endDate: string;

  @Prop({ required: false })
  grade: string;

  @Prop({ required: false })
  reason: string;
}

export const EducationSchema = SchemaFactory.createForClass(Education);
