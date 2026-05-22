import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

export type EmploymentInfoDocumentV2 = EmploymentInfoV2 & Document;

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'employment_info_v2',
})
export class EmploymentInfoV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
    // Note: unique index defined at schema level below
  })
  userId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: false,
    autopopulate: {
      select: 'categoryName categoryCode displayName filterCode',
    },
  })
  employmentType?: Types.ObjectId;

  @Prop({ type: Date, required: true })
  joinDate!: Date;

  @Prop({ type: Date, required: false })
  exitDate?: Date;

  @Prop({ type: String, required: false, trim: true })
  workLocation?: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: false,
    autopopulate: {
      select: 'categoryName categoryCode displayName filterCode',
    },
  })
  workMode?: Types.ObjectId;
}

export const EmploymentInfoSchemaV2 = SchemaFactory.createForClass(EmploymentInfoV2);

// Apply plugin for automatic ObjectId/Date transformation
EmploymentInfoSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['userId', 'employmentType', 'workMode'],
  dateFields: ['joinDate', 'exitDate'],
});

// Indexes
EmploymentInfoSchemaV2.index({ userId: 1 }, { unique: true });
EmploymentInfoSchemaV2.index({ joinDate: 1 });
EmploymentInfoSchemaV2.index({ employmentType: 1 });
EmploymentInfoSchemaV2.index({ workMode: 1 });
