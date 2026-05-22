import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { ApprovalGroupType } from '../../common/constants/workflow.constants';

export type ApprovalGroupDocumentV2 = ApprovalGroupV2 &
  Document & {
    createdAt: Date;
    updatedAt: Date;
  };

/**
 * Approval Group Schema
 *
 * Represents a group of approvers that can participate in workflow steps.
 * Groups are reusable across multiple workflow definitions.
 *
 * System groups (isSystemGroup=true) use dynamic member resolution:
 *  - REPORTING_AUTHORITY → requester's reportingManagerId
 *  - FUNCTIONAL_AUTHORITY → requester's functionalManagerId
 * Standard groups use the static memberIds list.
 */
@Schema({
  collection: 'approval_groups_v2',
  timestamps: true,
})
export class ApprovalGroupV2 {
  @Prop({ required: true, type: String, trim: true })
  name!: string;

  @Prop({ type: String, trim: true })
  description?: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: true,
    index: true,
  })
  status!: Types.ObjectId;

  @Prop({
    type: [{ type: MongooseSchema.Types.ObjectId, ref: 'UserV2' }],
    default: [],
  })
  memberIds!: Types.ObjectId[];

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    default: null,
    index: true,
  })
  organizationId!: Types.ObjectId | null;

  @Prop({
    type: String,
    enum: Object.values(ApprovalGroupType),
    default: ApprovalGroupType.STANDARD,
    index: true,
  })
  groupType!: string;

  @Prop({ type: Boolean, default: false })
  isSystemGroup!: boolean;
}

export const ApprovalGroupSchemaV2 = SchemaFactory.createForClass(ApprovalGroupV2);

ApprovalGroupSchemaV2.index({ organizationId: 1, name: 1 }, { unique: true });
