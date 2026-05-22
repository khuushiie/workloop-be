import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Schema as MongooseSchema } from "mongoose";
import { User } from "../../users/schemas/user.schema";

@Schema({ timestamps: true })
export class SurveyTemplate extends Document {
  @Prop({ required: true })
  title: string;

  @Prop({ type: Object, required: true })
  survey_json: Record<string, any>;

  @Prop({ required: false })
  type: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: "User", required: true })
  created_by: User;
}

export const SurveyTemplateSchema =
  SchemaFactory.createForClass(SurveyTemplate);
