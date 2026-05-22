import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';

export type WorkflowDefinitionDocumentV2 = WorkflowDefinitionV2 &
  Document & {
    createdAt: Date;
    updatedAt: Date;
  };

/**
 * Definition of a single step in the workflow.
 * Each step references an approval group and has sequence-based ordering.
 */
@Schema({ _id: false })
export class WorkflowStepDefinitionV2 {
  @Prop({
    required: true,
    type: MongooseSchema.Types.ObjectId,
    ref: 'ApprovalGroupV2',
  })
  groupId!: Types.ObjectId;

  @Prop({ required: true })
  sequence!: number;

  @Prop({ default: false })
  canBeSkipped!: boolean;
}

export const WorkflowStepDefinitionSchemaV2 =
  SchemaFactory.createForClass(WorkflowStepDefinitionV2);

/**
 * Workflow Definition Schema
 *
 * Defines the template/blueprint for approval workflows.
 * Uses moduleId from PermissionV2 to determine which module this workflow applies to.
 * Steps reference approval groups instead of fixed roles.
 */
@Schema({
  collection: 'workflow_definitions_v2',
  timestamps: true,
})
export class WorkflowDefinitionV2 {
  @Prop({ required: true, type: String, trim: true })
  name!: string;

  @Prop({ type: String, trim: true })
  description?: string;

  /**
   * Reference to PermissionV2 module (replaces ApprovalRequestType enum)
   */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'PermissionV2',
    required: true,
    index: true,
  })
  moduleId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    default: null,
    index: true,
  })
  organizationId!: Types.ObjectId | null;

  @Prop({ type: Boolean, default: true, index: true })
  isActive!: boolean;

  @Prop({ type: Boolean, default: false, index: true })
  isDeleted!: boolean;

  /**
   * If true, admin can approve the request mid-flow,
   * which skips all remaining approval groups.
   */
  @Prop({ default: false })
  canAdminApproveMidFlow!: boolean;

  @Prop({ type: [WorkflowStepDefinitionSchemaV2], default: [] })
  steps!: WorkflowStepDefinitionV2[];
}

export const WorkflowDefinitionSchemaV2 = SchemaFactory.createForClass(WorkflowDefinitionV2);

// Multiple definitions per (moduleId, organizationId) allowed; only one isActive per module.
WorkflowDefinitionSchemaV2.index({
  moduleId: 1,
  organizationId: 1,
  isActive: 1,
});

// Unique constraint: organization cannot have duplicate workflow names (excluding soft-deleted)
WorkflowDefinitionSchemaV2.index(
  { name: 1, organizationId: 1 },
  { unique: true, partialFilterExpression: { isDeleted: { $ne: true } } },
);
