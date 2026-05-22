import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';
import { WeekOffRuleSchemaV2, WeekOffRuleV2 } from './week-off-config.schema.v2';

export interface WeekOffConfigHistoryDocumentV2 extends WeekOffConfigHistoryV2, Document {}

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'week_off_config_history_v2',
})
export class WeekOffConfigHistoryV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({ type: [WeekOffRuleSchemaV2], default: [] })
  rules!: WeekOffRuleV2[];

  @Prop({ type: String, trim: true, default: 'Week off' })
  label?: string;

  @Prop({ type: Date, required: true })
  effectiveFrom!: Date;

  @Prop({ type: Date, default: null })
  effectiveTo?: Date | null;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
  })
  changedBy!: Types.ObjectId;

  @Prop({ type: String, trim: true, default: null })
  changeReason?: string | null;
}

export const WeekOffConfigHistorySchemaV2 = SchemaFactory.createForClass(WeekOffConfigHistoryV2);

WeekOffConfigHistorySchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['organizationId', 'changedBy'],
  dateFields: ['effectiveFrom', 'effectiveTo'],
});

WeekOffConfigHistorySchemaV2.index({ organizationId: 1, effectiveFrom: -1 });
WeekOffConfigHistorySchemaV2.index({ organizationId: 1, effectiveTo: 1 });
