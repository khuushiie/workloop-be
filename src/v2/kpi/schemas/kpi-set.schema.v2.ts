import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins/object-id-transform.plugin';

export interface KpiSetDocumentV2 extends KpiSetV2, Document {}

export enum TimelineType {
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
  YEARLY = 'YEARLY',
}

/**
 * KPI Set Schema V2
 *
 * Groups multiple KPIs together with a timeline (weekly/monthly/yearly).
 * Scoped by organization.
 */
@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'kpi_sets_v2',
})
export class KpiSetV2 {
  @Prop({
    type: Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({ type: String, required: true, maxlength: 50 })
  code!: string;

  @Prop({ type: String, required: true, maxlength: 200 })
  name!: string;

  @Prop({ type: String, maxlength: 1000 })
  description?: string;

  @Prop({
    type: String,
    required: true,
    enum: Object.values(TimelineType),
    index: true,
  })
  timeline!: TimelineType;

  @Prop({ type: [Types.ObjectId], ref: 'KpiV2', required: true })
  kpiIds!: Types.ObjectId[];

  @Prop({ type: Number, default: 1, min: 1 })
  points!: number;

  @Prop({ type: Boolean, required: true, default: true, index: true })
  isActive!: boolean;

  @Prop({ type: Number, min: 1 })
  minKpisToComplete?: number;

  @Prop({ type: Boolean, default: false, index: true })
  isDeleted!: boolean;
}

export const KpiSetSchemaV2 = SchemaFactory.createForClass(KpiSetV2);

// Apply ObjectId transform plugin
KpiSetSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['organizationId', 'kpiIds'],
});

// Indexes (scoped by organization)
KpiSetSchemaV2.index({ organizationId: 1, code: 1 }, { unique: true });
KpiSetSchemaV2.index({ organizationId: 1, timeline: 1, isActive: 1 });
KpiSetSchemaV2.index({ organizationId: 1, isActive: 1 });
KpiSetSchemaV2.index({ organizationId: 1, isDeleted: 1 });

// Validation: 1-20 KPIs per set
KpiSetSchemaV2.pre('save', function (next) {
  if (this.kpiIds.length < 1) {
    return next(new Error('Set must have at least 1 KPI'));
  }
  if (this.kpiIds.length > 20) {
    return next(new Error('Set cannot have more than 20 KPIs'));
  }
  next();
});
