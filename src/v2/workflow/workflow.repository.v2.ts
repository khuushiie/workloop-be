import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import {
  WorkflowDefinitionDocumentV2,
  WorkflowDefinitionV2,
} from './schemas/workflow-definition.schema.v2';
import {
  ApprovalInstanceDocumentV2,
  ApprovalInstanceV2,
  ApprovalStepV2,
} from './schemas/approval-instance.schema.v2';
import {
  ApprovalGroupType,
  WORKFLOW_STATUS_LABELS,
  WorkflowDecision,
  WorkflowStatus,
} from '../common/constants/workflow.constants';

@Injectable()
export class WorkflowRepositoryV2 {
  constructor(
    @InjectModel(WorkflowDefinitionV2.name)
    private readonly definitionModel: Model<WorkflowDefinitionDocumentV2>,
    @InjectModel(ApprovalInstanceV2.name)
    private readonly instanceModel: Model<ApprovalInstanceDocumentV2>,
  ) {}

  // ============================================================
  // WORKFLOW DEFINITION METHODS
  // ============================================================

  /**
   * Find an active workflow definition by module ID (excludes soft-deleted)
   */
  async findDefinitionByModuleId(
    moduleId: Types.ObjectId,
    organizationId?: Types.ObjectId | null,
  ): Promise<WorkflowDefinitionDocumentV2 | null> {
    const filter: Record<string, unknown> = {
      moduleId,
      isActive: true,
      isDeleted: { $ne: true },
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = organizationId;
    }
    return this.definitionModel.findOne(filter).lean().exec();
  }

  /**
   * Find a workflow definition by name and organization (excludes soft-deleted).
   * Used to enforce unique (name, organizationId) constraint.
   */
  async findDefinitionByNameAndOrg(
    name: string,
    organizationId?: Types.ObjectId | null,
  ): Promise<WorkflowDefinitionDocumentV2 | null> {
    const filter: Record<string, unknown> = {
      name: name.trim(),
      isDeleted: { $ne: true },
    };
    filter.organizationId =
      organizationId && Types.ObjectId.isValid(organizationId) ? organizationId : null;
    return this.definitionModel.findOne(filter).lean().exec();
  }

  /**
   * Find a workflow definition by its ID (excludes soft-deleted)
   */
  async findDefinitionById(
    definitionId: string | Types.ObjectId,
    organizationId?: Types.ObjectId | null,
  ): Promise<WorkflowDefinitionDocumentV2 | null> {
    const id = typeof definitionId === 'string' ? new Types.ObjectId(definitionId) : definitionId;
    const filter: Record<string, unknown> = {
      _id: id,
      isDeleted: { $ne: true },
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = organizationId;
    }
    return this.definitionModel.findOne(filter).lean().exec();
  }

  /**
   * Find all workflow definitions (excludes soft-deleted)
   */
  async findAllDefinitions(
    organizationId?: Types.ObjectId | null,
  ): Promise<WorkflowDefinitionDocumentV2[]> {
    const filter: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = organizationId;
    }
    return this.definitionModel.find(filter).lean().exec();
  }

  /**
   * Find all workflow definitions for a module+org (excludes soft-deleted).
   * Used to deactivate others when activating one, and to enforce single-active.
   */
  async findDefinitionsByModuleId(
    moduleId: Types.ObjectId,
    organizationId?: Types.ObjectId | null,
  ): Promise<WorkflowDefinitionDocumentV2[]> {
    const filter: Record<string, unknown> = {
      moduleId,
      isDeleted: { $ne: true },
    };
    if (organizationId !== undefined && organizationId !== null) {
      filter.organizationId =
        organizationId && Types.ObjectId.isValid(organizationId) ? organizationId : null;
    }
    return this.definitionModel.find(filter).lean().exec();
  }

  /**
   * Set isActive=false for all definitions with same moduleId+orgId,
   * except the one with excludeDefinitionId (if provided).
   */
  async deactivateOtherDefinitionsForModule(
    moduleId: Types.ObjectId,
    organizationId: Types.ObjectId | null,
    excludeDefinitionId?: Types.ObjectId,
  ): Promise<number> {
    const filter: Record<string, unknown> = {
      moduleId,
      organizationId,
      isActive: true,
      isDeleted: { $ne: true },
    };
    if (excludeDefinitionId) {
      filter._id = { $ne: excludeDefinitionId };
    }
    const result = await this.definitionModel
      .updateMany(filter, { $set: { isActive: false } })
      .exec();
    return result.modifiedCount;
  }

  /**
   * Create a workflow definition
   */
  async createDefinition(
    data: Partial<WorkflowDefinitionV2>,
  ): Promise<WorkflowDefinitionDocumentV2> {
    const definition = new this.definitionModel(data);
    return definition.save();
  }

  /**
   * Update a workflow definition by ID
   */
  async updateDefinitionById(
    definitionId: Types.ObjectId,
    data: Partial<WorkflowDefinitionV2>,
    organizationId?: Types.ObjectId | null,
  ): Promise<WorkflowDefinitionDocumentV2 | null> {
    const filter: Record<string, unknown> = {
      _id: definitionId,
      isDeleted: { $ne: true },
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = organizationId;
    }
    return this.definitionModel.findOneAndUpdate(filter, { $set: data }, { new: true }).exec();
  }

  /**
   * Soft delete a workflow definition by ID (sets isDeleted: true).
   * Scoped to organization.
   */
  async softDeleteDefinitionById(
    definitionId: Types.ObjectId,
    organizationId: Types.ObjectId | null,
  ): Promise<WorkflowDefinitionDocumentV2 | null> {
    const filter: Record<string, unknown> = {
      _id: definitionId,
      isDeleted: { $ne: true },
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = organizationId;
    }
    return this.definitionModel
      .findOneAndUpdate(filter, { $set: { isDeleted: true, isActive: false } }, { new: true })
      .exec();
  }

  /**
   * Count approval instances that are in progress (isCompleted: false)
   * for a given workflow definition. Used to block delete when instances are active.
   */
  async countInProgressInstancesByDefinitionId(definitionId: Types.ObjectId): Promise<number> {
    return this.instanceModel
      .countDocuments({
        workflowDefinitionId: definitionId,
        isCompleted: false,
      })
      .exec();
  }

  // ============================================================
  // APPROVAL INSTANCE METHODS
  // ============================================================

  /**
   * Create a new approval instance
   */
  async createInstance(data: {
    workflowDefinitionId?: Types.ObjectId;
    moduleId: Types.ObjectId;
    requestId: Types.ObjectId;
    requesterId: Types.ObjectId;
    steps: ApprovalStepV2[];
    status: string;
    statusLabel: string;
    currentSequence: number;
    currentActorIds: Types.ObjectId[];
    canAdminApproveMidFlow: boolean;
    metadata?: Record<string, unknown>;
  }): Promise<ApprovalInstanceDocumentV2> {
    const instance = new this.instanceModel({
      ...data,
      isCompleted: false,
      isRejected: false,
    });
    return instance.save();
  }

  /**
   * Create an auto-approved approval instance (e.g. for Admin requesters).
   */
  async createAutoApprovedInstance(data: {
    workflowDefinitionId?: Types.ObjectId;
    moduleId: Types.ObjectId;
    requestId: Types.ObjectId;
    requesterId: Types.ObjectId;
    approvedByUserId: Types.ObjectId;
    approvedByUserName?: string;
    groupId?: Types.ObjectId;
    groupName: string;
    metadata?: Record<string, unknown>;
  }): Promise<ApprovalInstanceDocumentV2> {
    const steps: ApprovalStepV2[] = [
      {
        sequence: 1,
        ...(data.groupId != null ? { groupId: data.groupId } : {}),
        groupName: data.groupName,
        groupType: ApprovalGroupType.STANDARD,
        actorId: data.approvedByUserId,
        actorName: data.approvedByUserName,
        decision: WorkflowDecision.APPROVED,
        canBeSkipped: false,
        decidedAt: new Date(),
      },
    ];
    const instance = new this.instanceModel({
      ...(data.workflowDefinitionId != null
        ? { workflowDefinitionId: data.workflowDefinitionId }
        : {}),
      moduleId: data.moduleId,
      requestId: data.requestId,
      requesterId: data.requesterId,
      steps,
      status: WorkflowStatus.APPROVED,
      statusLabel: WORKFLOW_STATUS_LABELS[WorkflowStatus.APPROVED],
      currentSequence: 1,
      currentActorIds: [],
      canAdminApproveMidFlow: false,
      metadata: data.metadata ?? {},
      isCompleted: true,
      isRejected: false,
      completedAt: new Date(),
    });
    return instance.save();
  }

  /**
   * Find an approval instance by request ID only.
   * requestId is globally unique (domain entity _id), so moduleId is not needed.
   */
  async findInstanceByRequestId(
    requestId: string | Types.ObjectId,
  ): Promise<ApprovalInstanceDocumentV2 | null> {
    const requestIdObj = typeof requestId === 'string' ? new Types.ObjectId(requestId) : requestId;
    return this.instanceModel.findOne({ requestId: requestIdObj }).exec();
  }

  /**
   * Find an approval instance by module ID and request ID (legacy, kept for internal use)
   */
  async findInstanceByRequest(
    moduleId: Types.ObjectId | string,
    requestId: string | Types.ObjectId,
  ): Promise<ApprovalInstanceDocumentV2 | null> {
    const moduleIdObj = typeof moduleId === 'string' ? new Types.ObjectId(moduleId) : moduleId;
    const requestIdObj = typeof requestId === 'string' ? new Types.ObjectId(requestId) : requestId;

    return this.instanceModel.findOne({ moduleId: moduleIdObj, requestId: requestIdObj }).exec();
  }

  /**
   * Find an approval instance by ID
   */
  async findInstanceById(
    instanceId: string | Types.ObjectId,
  ): Promise<ApprovalInstanceDocumentV2 | null> {
    const id = typeof instanceId === 'string' ? new Types.ObjectId(instanceId) : instanceId;
    return this.instanceModel.findById(id).exec();
  }

  /**
   * Find pending approvals for an actor (user is in currentActorIds)
   */
  async findPendingForActor(
    actorId: string | Types.ObjectId,
    moduleId?: string,
  ): Promise<ApprovalInstanceDocumentV2[]> {
    const actorIdObj = typeof actorId === 'string' ? new Types.ObjectId(actorId) : actorId;

    const filter: FilterQuery<ApprovalInstanceDocumentV2> = {
      currentActorIds: actorIdObj,
      isCompleted: false,
    };

    if (moduleId) {
      filter.moduleId = new Types.ObjectId(moduleId);
    }

    return this.instanceModel.find(filter).sort({ updatedAt: -1 }).exec();
  }

  /**
   * Find instances by requester
   */
  async findByRequester(
    requesterId: string | Types.ObjectId,
    moduleId?: string,
  ): Promise<ApprovalInstanceDocumentV2[]> {
    const requesterIdObj =
      typeof requesterId === 'string' ? new Types.ObjectId(requesterId) : requesterId;

    const filter: FilterQuery<ApprovalInstanceDocumentV2> = {
      requesterId: requesterIdObj,
    };

    if (moduleId) {
      filter.moduleId = new Types.ObjectId(moduleId);
    }

    return this.instanceModel.find(filter).sort({ updatedAt: -1 }).exec();
  }

  /**
   * Update an approval instance
   */
  async updateInstance(
    instanceId: Types.ObjectId,
    data: Partial<{
      steps: ApprovalStepV2[];
      status: string;
      statusLabel: string;
      currentSequence: number;
      currentActorIds: Types.ObjectId[];
      isCompleted: boolean;
      isRejected: boolean;
      isCancelled: boolean;
      completedAt: Date;
    }>,
  ): Promise<ApprovalInstanceDocumentV2 | null> {
    return this.instanceModel.findByIdAndUpdate(instanceId, { $set: data }, { new: true }).exec();
  }

  /**
   * Count pending approvals for an actor
   */
  async countPendingForActor(actorId: string | Types.ObjectId, moduleId?: string): Promise<number> {
    const actorIdObj = typeof actorId === 'string' ? new Types.ObjectId(actorId) : actorId;

    const filter: FilterQuery<ApprovalInstanceDocumentV2> = {
      currentActorIds: actorIdObj,
      isCompleted: false,
    };

    if (moduleId) {
      filter.moduleId = new Types.ObjectId(moduleId);
    }

    return this.instanceModel.countDocuments(filter).exec();
  }
}
