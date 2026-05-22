import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

export type PreviousEmploymentDocumentV2 = PreviousEmploymentV2 & Document;

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'previous_employments_v2',
})
export class PreviousEmploymentV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
  })
  userId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  employerName!: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: false,
    trim: true,
  })
  designation?: Types.ObjectId;

  @Prop({ type: Date, required: false })
  startDate?: Date;

  @Prop({ type: Date, required: false })
  endDate?: Date;

  @Prop({ type: Number, required: false })
  annualCTC?: number;

  @Prop({ type: String, required: false })
  reasonForLeaving?: string;
}

export const PreviousEmploymentSchemaV2 = SchemaFactory.createForClass(PreviousEmploymentV2);

PreviousEmploymentSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['userId'],
  dateFields: ['startDate', 'endDate'],
});

// Indexes
PreviousEmploymentSchemaV2.index({ userId: 1 });
