import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins/object-id-transform.plugin';

export interface KpiSetAssignmentDocumentV2 extends KpiSetAssignmentV2, Document {}

export enum AssignmentStatusV2 {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

/**
 * KPI Set Assignment Schema V2
 *
 * Links users to their assigned KPI sets.
 * Scoped by organization.
 */
@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'kpi_set_assignments_v2',
})
export class KpiSetAssignmentV2 {
  @Prop({
    type: Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'UserV2', required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'KpiSetV2', required: true, index: true })
  setId!: Types.ObjectId;

  @Prop({
    type: String,
    required: true,
    enum: Object.values(AssignmentStatusV2),
    default: AssignmentStatusV2.ACTIVE,
    index: true,
  })
  status!: AssignmentStatusV2;

  @Prop({ type: Date, required: true })
  assignedDate!: Date;

  @Prop({ type: Types.ObjectId, ref: 'UserV2' })
  assignedBy?: Types.ObjectId;
}

export const KpiSetAssignmentSchemaV2 = SchemaFactory.createForClass(KpiSetAssignmentV2);

// Apply ObjectId transform plugin
KpiSetAssignmentSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['organizationId', 'userId', 'setId', 'assignedBy'],
});

// Indexes (scoped by organization)
KpiSetAssignmentSchemaV2.index({ organizationId: 1, userId: 1, status: 1 });
KpiSetAssignmentSchemaV2.index({ organizationId: 1, setId: 1, status: 1 });
KpiSetAssignmentSchemaV2.index({
  organizationId: 1,
  userId: 1,
  setId: 1,
  status: 1,
});
KpiSetAssignmentSchemaV2.index({ organizationId: 1, assignedDate: -1 });
