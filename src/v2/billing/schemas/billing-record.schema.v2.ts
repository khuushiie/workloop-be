import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';
import { BillingStatus } from '../enums';
import {
  BillingBreakdownItemSchemaV2,
  BillingBreakdownItemV2,
} from './billing-breakdown.embedded.schema.v2';

export interface BillingRecordDocumentV2 extends BillingRecordV2, Document {}

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'billing_records_v2',
})
export class BillingRecordV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({ type: Date, required: true, index: true })
  billingMonth!: Date;

  @Prop({ type: Number, required: true })
  totalAmount!: number;

  @Prop({
    type: String,
    enum: Object.values(BillingStatus),
    default: BillingStatus.PENDING,
  })
  status!: BillingStatus;

  @Prop({ type: Date, default: null })
  paidAt?: Date | null;

  @Prop({ type: [String], default: [] })
  paymentProofUrls!: string[];

  @Prop({ type: [BillingBreakdownItemSchemaV2], default: [] })
  breakdown!: BillingBreakdownItemV2[];
}

export const BillingRecordSchemaV2 = SchemaFactory.createForClass(BillingRecordV2);

BillingRecordSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['organizationId'],
});

BillingRecordSchemaV2.index({ organizationId: 1, billingMonth: 1 }, { unique: true });
