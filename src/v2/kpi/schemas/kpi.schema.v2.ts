import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins/object-id-transform.plugin';

export interface KpiDocumentV2 extends KpiV2, Document {}

/**
 * KPI Schema V2
 *
 * Stores individual KPI definitions scoped by organization.
 */
@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'kpis_v2',
})
export class KpiV2 {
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

  @Prop({ type: String, maxlength: 100 })
  category?: string;

  @Prop({ type: Boolean, required: true, default: true, index: true })
  isActive!: boolean;

  @Prop({ type: Boolean, required: true, default: false, index: true })
  isDeleted!: boolean;
}

export const KpiSchemaV2 = SchemaFactory.createForClass(KpiV2);

// Apply ObjectId transform plugin
KpiSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['organizationId'],
});

// Indexes (scoped by organization)
KpiSchemaV2.index({ organizationId: 1, code: 1 }, { unique: true });
KpiSchemaV2.index({ organizationId: 1, isActive: 1 });
KpiSchemaV2.index({ organizationId: 1, category: 1 });
KpiSchemaV2.index({ organizationId: 1, isDeleted: 1 });
