import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

export type SalaryStructureDocumentV2 = SalaryStructureV2 & Document;

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'salary_structures_v2',
})
export class SalaryStructureV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
  })
  userId!: Types.ObjectId;

  @Prop({ type: Number, default: 0 })
  basicSalary!: number;

  @Prop({ type: Number, default: 0 })
  ctc!: number;

  @Prop({ type: Number, default: 0 })
  houseRentAllowance!: number;

  @Prop({ type: Number, default: 0 })
  transportAllowance!: number;

  @Prop({ type: Number, default: 0 })
  medicalAllowance!: number;

  @Prop({ type: Number, default: 0 })
  specialAllowance!: number;

  @Prop({ type: Number, default: 0 })
  variablePay!: number;

  @Prop({ type: Number, default: 12 })
  pfPercentage!: number;

  @Prop({ type: Number, default: 200 })
  professionalTax!: number;

  @Prop({ type: Number, default: 10 })
  tdsPercentage!: number;

  @Prop({ type: Date, required: true })
  effectiveFrom!: Date;
}

export const SalaryStructureSchemaV2 = SchemaFactory.createForClass(SalaryStructureV2);

// Apply plugin for automatic ObjectId/Date transformation
SalaryStructureSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['userId'],
  dateFields: ['effectiveFrom'],
});

// Indexes
SalaryStructureSchemaV2.index({ userId: 1 });
SalaryStructureSchemaV2.index({ userId: 1, effectiveFrom: -1 });
