import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

export type EducationDocumentV2 = EducationV2 & Document;

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'educations_v2',
})
export class EducationV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
  })
  userId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  institutionName!: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: false,
    trim: true,
  })
  discipline?: Types.ObjectId;

  @Prop({ type: Date, required: false })
  startDate?: Date;

  @Prop({ type: Date, required: false })
  endDate?: Date;

  @Prop({ type: String, required: false })
  grade?: string;

  @Prop({ type: Number, required: false })
  percentage?: number;

  @Prop({ type: String, required: false, trim: true })
  explainBreaks?: string;
}

export const EducationSchemaV2 = SchemaFactory.createForClass(EducationV2);

EducationSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['userId'],
  dateFields: ['startDate', 'endDate'],
});

EducationSchemaV2.index({ userId: 1 });
