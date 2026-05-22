import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { ApprovalGroupType, WorkflowDecision } from '../../common/constants/workflow.constants';
import { WorkflowDefinitionV2 } from './workflow-definition.schema.v2';

export type ApprovalInstanceDocumentV2 = ApprovalInstanceV2 &
  Document & {
    createdAt: Date;
    updatedAt: Date;
  };

/**
 * Runtime state of a single approval step.
 * Uses groupId instead of WorkflowRole.
 */
@Schema({ _id: false })
export class ApprovalStepV2 {
  @Prop({ required: true })
  sequence!: number;

  @Prop({
    required: false,
    type: MongooseSchema.Types.ObjectId,
    ref: 'ApprovalGroupV2',
  })
  groupId?: Types.ObjectId;

  @Prop({ type: String })
  groupName?: string;

  @Prop({
    type: String,
    enum: Object.values(ApprovalGroupType),
    default: ApprovalGroupType.STANDARD,
  })
  groupType!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'UserV2', required: false })
  actorId?: Types.ObjectId;

  @Prop({ type: String, required: false })
  actorName?: string;

  @Prop({
    type: String,
    enum: Object.values(WorkflowDecision),
    default: WorkflowDecision.PENDING,
  })
  decision!: WorkflowDecision;

  @Prop({ default: false })
  canBeSkipped!: boolean;

  @Prop({ type: Date, required: false })
  decidedAt?: Date;

  @Prop({ type: String, required: false })
  remarks?: string;
}

export const ApprovalStepSchemaV2 = SchemaFactory.createForClass(ApprovalStepV2);

/**
 * Approval Instance Schema
 *
 * Runtime instance tracking the actual approval progress for a specific request.
 * Uses moduleId (ref to PermissionV2) instead of ApprovalRequestType enum.
 * Uses group-based steps instead of role-based steps.
 */
@Schema({
  collection: 'approval_instances_v2',
  timestamps: true,
})
export class ApprovalInstanceV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: WorkflowDefinitionV2.name,
    required: false,
  })
  workflowDefinitionId?: Types.ObjectId;

  /**
   * Module reference from PermissionV2 (replaces requestType enum)
   */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'PermissionV2',
    required: true,
    index: true,
  })
  moduleId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, index: true })
  requestId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
    index: true,
  })
  requesterId!: Types.ObjectId;

  @Prop({ type: [ApprovalStepSchemaV2], default: [] })
  steps!: ApprovalStepV2[];

  /**
   * Dynamic status string: 'pending_seq_1', 'pending_seq_2', 'approved', 'rejected', etc.
   */
  @Prop({ required: true, type: String })
  status!: string;

  @Prop({ required: true, type: String })
  statusLabel!: string;

  @Prop({ default: 1 })
  currentSequence!: number;

  /**
   * Multiple group members can act on the current step.
   * Replaces single currentActorId.
   */
  @Prop({
    type: [{ type: MongooseSchema.Types.ObjectId, ref: 'UserV2' }],
    default: [],
  })
  currentActorIds!: Types.ObjectId[];

  /**
   * Whether admin can approve mid-flow (copied from definition)
   */
  @Prop({ default: false })
  canAdminApproveMidFlow!: boolean;

  @Prop({ default: false })
  isCompleted!: boolean;

  @Prop({ default: false })
  isRejected!: boolean;

  @Prop({ default: false })
  isCancelled!: boolean;

  @Prop({ type: Date, required: false })
  completedAt?: Date;

  @Prop({ type: Object, default: {} })
  metadata?: Record<string, unknown>;
}

export const ApprovalInstanceSchemaV2 = SchemaFactory.createForClass(ApprovalInstanceV2);

// Compound indexes for efficient queries
ApprovalInstanceSchemaV2.index({ moduleId: 1, requestId: 1 }, { unique: true });
ApprovalInstanceSchemaV2.index({ currentActorIds: 1, isCompleted: 1 });
ApprovalInstanceSchemaV2.index({ requesterId: 1, moduleId: 1 });
ApprovalInstanceSchemaV2.index({ status: 1, moduleId: 1 });
ApprovalInstanceSchemaV2.index({ workflowDefinitionId: 1, isCompleted: 1 });
