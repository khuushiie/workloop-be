import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { V2_SUBDOCUMENT_OPTIONS } from '../../common/schemas';
import { SubscriptionPlanType } from '../enums';

@Schema(V2_SUBDOCUMENT_OPTIONS)
export class BillingBreakdownItemV2 {
  @Prop({ type: Date, required: true })
  periodStart!: Date;

  @Prop({ type: Date, required: true })
  periodEnd!: Date;

  @Prop({
    type: String,
    enum: Object.values(SubscriptionPlanType),
    required: true,
  })
  planType!: SubscriptionPlanType;

  @Prop({ type: Number, required: true })
  daysActive!: number;

  @Prop({ type: Number, required: true })
  totalDaysInMonth!: number;

  @Prop({ type: Number, required: true })
  userLimit!: number;

  @Prop({ type: Number, required: true })
  costPerDeveloper!: number;

  @Prop({ type: Number, required: true })
  amount!: number;
}

export const BillingBreakdownItemSchemaV2 = SchemaFactory.createForClass(BillingBreakdownItemV2);
