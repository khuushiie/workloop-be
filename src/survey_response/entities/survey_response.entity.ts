import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Schema as MongooseSchema, ObjectId, Types } from "mongoose";

export class ResponseItem {
  @Prop({ required: true })
  questionId: string;

  @Prop({ required: true })
  type: string;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  answer: any;
}

@Schema({ timestamps: true })
export class SurveyResponse extends Document {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: "User", required: false })
  user?: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: "Survey", required: true })
  survey: Types.ObjectId;

  @Prop({ type: [Object], required: true })
  responses: ResponseItem[];
}

export const SurveyResponseSchema =
  SchemaFactory.createForClass(SurveyResponse);
