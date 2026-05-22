import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins/object-id-transform.plugin';

export interface SurveyDocumentV2 extends SurveyV2, Document {}

@Schema({ _id: false })
class QuestionOptionV2 {
  @Prop({ type: String, required: true })
  label!: string;

  @Prop({ type: String, required: true })
  value!: string;
}

@Schema({ _id: false })
class SurveyAssigneeV2 {
  @Prop({
    type: String,
    required: true,
    enum: ['individual', 'department', 'role', 'designation'],
  })
  type!: 'individual' | 'department' | 'role' | 'designation';

  @Prop({
    type: [{ type: Types.ObjectId }],
    required: true,
    default: [],
  })
  value!: Types.ObjectId[];
}

@Schema()
class SurveyQuestionV2 {
  _id!: Types.ObjectId;

  @Prop({ type: String, required: true })
  questionText!: string;

  @Prop({
    type: String,
    required: true,
    enum: ['short_text', 'long_text', 'number', 'mcq', 'rating', 'date', 'checkbox'],
  })
  type!: string;

  @Prop({ type: [QuestionOptionV2], default: [] })
  options!: QuestionOptionV2[];

  @Prop({ type: Boolean, default: true })
  isRequired!: boolean;

  @Prop({ type: Number, required: true })
  orderIndex!: number;

  @Prop({ type: Number, required: false, min: 1, max: 10 })
  maxRating?: number;
}

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'surveys_v2',
})
export class SurveyV2 {
  @Prop({ type: String, required: true, maxlength: 200 })
  title!: string;

  @Prop({ type: String, maxlength: 500 })
  description?: string;

  @Prop({ type: [SurveyQuestionV2], required: true })
  questions!: SurveyQuestionV2[];

  @Prop({ type: Date, required: true })
  startTime!: Date;

  @Prop({ type: Date, required: true })
  endTime!: Date;

  @Prop({
    type: String,
    enum: ['draft', 'published', 'template', 'inactive'],
    default: 'draft',
  })
  status!: string;

  @Prop({ type: Types.ObjectId, ref: 'users_v2', required: true })
  createdBy!: Types.ObjectId;

  @Prop({ type: SurveyAssigneeV2, required: true })
  assignee!: SurveyAssigneeV2;

  @Prop({
    type: Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    default: null,
    index: true,
  })
  organizationId!: Types.ObjectId | null;
}

export const SurveySchemaV2 = SchemaFactory.createForClass(SurveyV2);
SurveySchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['createdBy', 'assignee.value'],
});
