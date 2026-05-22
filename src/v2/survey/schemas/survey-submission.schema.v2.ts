import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins/object-id-transform.plugin';
import { SurveyV2 } from './survey.schema.v2';

export interface SurveySubmissionDocumentV2 extends SurveySubmissionV2, Document {}

@Schema({ _id: false })
class SurveyAnswerV2 {
  @Prop({ type: Types.ObjectId, required: true })
  questionId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.Mixed })
  value?: string | string[];

  @Prop({ type: Number })
  numericValue?: number;

  @Prop({ type: Boolean })
  BooleanValue?: boolean;

  @Prop({ type: Date })
  dateValue?: Date;

  @Prop({ type: String })
  selectedOptionLabel?: string;
}

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'survey_submissions_v2',
})
export class SurveySubmissionV2 {
  @Prop({
    type: Types.ObjectId,
    ref: SurveyV2.name,
    required: true,
    index: true,
  })
  surveyId!: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: 'users_v2',
    required: false,
    index: true,
  })
  userId?: Types.ObjectId;

  @Prop({ type: [SurveyAnswerV2], required: true })
  answers!: SurveyAnswerV2[];

  @Prop({ type: Types.ObjectId, required: true })
  status!: Types.ObjectId;

  @Prop({ type: Date, default: Date.now })
  submittedAt!: Date;

  @Prop({ type: Date, required: true })
  startTime!: Date;

  @Prop({ type: Date, required: true })
  endTime!: Date;

  @Prop()
  createdAt!: Date;

  @Prop()
  updatedAt!: Date;
}

export const SurveySubmissionSchemaV2 = SchemaFactory.createForClass(SurveySubmissionV2);

SurveySubmissionSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['surveyId', 'userId', 'status'],
});

SurveySubmissionSchemaV2.index({ surveyId: 1, userId: 1 });
SurveySubmissionSchemaV2.index({ 'answers.questionId': 1 });
