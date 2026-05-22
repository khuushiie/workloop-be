import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

@Schema({ timestamps: true })
export class Survey extends Document {
  @Prop({ required: true })
  title!: string;

  @Prop({ required: true })
  description!: string;

  @Prop({ type: Object, required: true })
  survey_json!: Record<string, any>;

  @Prop({ type: Boolean })
  isActive!: boolean;

  @Prop({ type: Date })
  startDate!: Date;

  @Prop({ type: Date })
  endDate!: Date;

  @Prop({ type: Boolean })
  anonymity!: boolean;

    @Prop({ 
      type: [{ type: Types.ObjectId, ref: "User" }],
      required: true 
    })
    assignedTo!: Types.ObjectId[];

    @Prop({ type: String, enum: ["draft", "published"], default: "draft" })
    status!: string
}

export const SurveySchema = SchemaFactory.createForClass(Survey);
