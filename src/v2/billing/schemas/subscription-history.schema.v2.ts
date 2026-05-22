import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';
import { SubscriptionPlanType } from '../enums';

export interface SubscriptionHistoryDocumentV2 extends SubscriptionHistoryV2, Document {}

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'subscription_history_v2',
})
export class SubscriptionHistoryV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(SubscriptionPlanType),
    required: true,
  })
  planType!: SubscriptionPlanType;

  @Prop({ type: Number, required: true })
  userLimit!: number;

  @Prop({ type: Date, required: true })
  startDate!: Date;

  @Prop({ type: Date, default: null })
  endDate?: Date | null;

  @Prop({ type: Number, required: true })
  costPerDeveloperPerMonth!: number;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    default: null,
  })
  changedBy?: Types.ObjectId | null;

  @Prop({ type: String, trim: true, default: null })
  changeReason?: string | null;
}

export const SubscriptionHistorySchemaV2 = SchemaFactory.createForClass(SubscriptionHistoryV2);

SubscriptionHistorySchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['organizationId', 'changedBy'],
});

SubscriptionHistorySchemaV2.index({ organizationId: 1, startDate: -1 });
SubscriptionHistorySchemaV2.index({ organizationId: 1, endDate: 1 });
