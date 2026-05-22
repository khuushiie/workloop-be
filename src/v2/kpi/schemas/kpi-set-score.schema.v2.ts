import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins/object-id-transform.plugin';

export interface KpiSetScoreDocumentV2 extends KpiSetScoreV2, Document {}

export enum ApprovalStatusV2 {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

/**
 * KPI Completion Status Item
 * Tracks completion of individual KPIs within a set
 */
@Schema({ _id: false })
export class KpiCompletionItem {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'KpiV2', required: true })
  kpiId!: Types.ObjectId;

  @Prop({ type: Boolean, required: true, default: false })
  isCompleted!: boolean;
}

export const KpiCompletionItemSchema = SchemaFactory.createForClass(KpiCompletionItem);

/**
 * KPI Set Score Schema V2
 *
 * Records user performance scores for assigned KPI sets
 * Tracks individual KPI completion and approval workflow
 */
@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'kpi_set_scores_v2',
})
export class KpiSetScoreV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
    index: true,
  })
  userId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'KpiSetV2',
    required: true,
    index: true,
  })
  setId!: Types.ObjectId;

  @Prop({
    type: [KpiCompletionItemSchema],
    required: true,
    validate: {
      validator: function (items: KpiCompletionItem[]) {
        return items && items.length > 0;
      },
      message: 'kpiCompletionStatus must contain at least one item',
    },
  })
  kpiCompletionStatus!: KpiCompletionItem[];

  @Prop({ type: Number, required: true, min: 0 })
  pointsEarned!: number;

  @Prop({ type: String, required: true, maxlength: 50, index: true })
  period!: string;

  @Prop({ type: String, maxlength: 2000 })
  comment?: string;

  @Prop({ type: Date, required: true, index: true })
  periodStart!: Date;

  @Prop({ type: Date, required: true, index: true })
  periodEnd!: Date;

  @Prop({
    type: String,
    required: true,
    enum: Object.values(ApprovalStatusV2),
    default: ApprovalStatusV2.PENDING,
    index: true,
  })
  approvalStatus!: ApprovalStatusV2;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'UserV2' })
  approvedById?: Types.ObjectId;

  @Prop({ type: Date })
  approvedAt?: Date;
}

export const KpiSetScoreSchemaV2 = SchemaFactory.createForClass(KpiSetScoreV2);

// Apply ObjectId transform plugin
KpiSetScoreSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['organizationId', 'userId', 'setId', 'approvedById', 'kpiCompletionStatus.kpiId'],
});

// Compound indexes for efficient queries (scoped by organization)
KpiSetScoreSchemaV2.index({ organizationId: 1, userId: 1, period: 1 });
KpiSetScoreSchemaV2.index({ organizationId: 1, setId: 1, period: 1 });
KpiSetScoreSchemaV2.index({ organizationId: 1, userId: 1, setId: 1, period: 1 }, { unique: true });
KpiSetScoreSchemaV2.index({
  organizationId: 1,
  approvalStatus: 1,
  createdAt: -1,
});
KpiSetScoreSchemaV2.index({ organizationId: 1, periodStart: 1, periodEnd: 1 });

// Pre-save validation hook
KpiSetScoreSchemaV2.pre('save', function (next) {
  // Validate periodStart < periodEnd
  if (this.periodStart >= this.periodEnd) {
    return next(new Error('periodStart must be before periodEnd'));
  }

  // Validate unique KPI IDs in completionStatus
  const kpiIds = this.kpiCompletionStatus.map((item) => item.kpiId.toString());
  const uniqueKpiIds = new Set(kpiIds);
  if (kpiIds.length !== uniqueKpiIds.size) {
    return next(new Error('Duplicate KPI IDs found in kpiCompletionStatus'));
  }

  next();
});
