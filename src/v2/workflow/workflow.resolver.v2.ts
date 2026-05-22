import { BadRequestException, forwardRef, Inject, Injectable } from '@nestjs/common';
import { ApprovalGroupRepositoryV2 } from './approval-group.repository.v2';
import {
  WorkflowDefinitionV2,
  WorkflowStepDefinitionV2,
} from './schemas/workflow-definition.schema.v2';
import { WorkflowStepAssignment } from './interfaces/workflow.types.v2';
import { Types } from 'mongoose';
import { ApprovalGroupType } from '../common/constants/workflow.constants';
import { UsersRepositoryV2 } from '../users/users.repository.v2';
import { ApprovalGroupDocumentV2 } from './schemas/approval-group.schema.v2';

/**
 * WorkflowResolverV2
 *
 * Responsible for resolving workflow steps for a specific request.
 * Determines who the approvers are based on group membership.
 * For dynamic system groups (Reporting/Functional Authority), resolves
 * the requester's manager hierarchy at runtime.
 */
@Injectable()
export class WorkflowResolverV2 {
  constructor(
    private readonly approvalGroupRepository: ApprovalGroupRepositoryV2,
    @Inject(forwardRef(() => UsersRepositoryV2))
    private readonly usersRepository: UsersRepositoryV2,
  ) {}

  /**
   * Resolve workflow steps — looks up each group's members.
   * For dynamic groups, resolves the requester's manager instead of static memberIds.
   */
  async resolveSteps(
    definition: WorkflowDefinitionV2,
    organizationId: string | null,
    requesterId: Types.ObjectId,
  ): Promise<WorkflowStepAssignment[]> {
    const sortedSteps = [...definition.steps].sort(
      (a: WorkflowStepDefinitionV2, b: WorkflowStepDefinitionV2) => a.sequence - b.sequence,
    );

    const assignments: WorkflowStepAssignment[] = [];

    for (const step of sortedSteps) {
      const group = await this.approvalGroupRepository.findById(
        step.groupId,
        organizationId ? new Types.ObjectId(organizationId) : null,
      );

      if (!group) {
        continue;
      }

      const memberIds = await this.resolveGroupMembers(group, requesterId);

      assignments.push({
        sequence: step.sequence,
        groupId: step.groupId,
        groupName: group.name,
        groupType: group.groupType ?? ApprovalGroupType.STANDARD,
        canBeSkipped: step.canBeSkipped ?? false,
        memberIds,
      });
    }

    return assignments;
  }

  /**
   * Resolve members for a group. Standard groups use static memberIds.
   * Dynamic groups resolve the requester's reporting or functional manager.
   */
  async resolveGroupMembers(
    group: ApprovalGroupDocumentV2,
    requesterId: Types.ObjectId,
  ): Promise<Types.ObjectId[]> {
    const groupType = group.groupType ?? ApprovalGroupType.STANDARD;

    if (groupType === ApprovalGroupType.STANDARD) {
      return group.memberIds ?? [];
    }

    const requester = await this.usersRepository.findById(requesterId.toString());
    if (!requester) {
      throw new BadRequestException('Requester not found — cannot resolve dynamic approval group');
    }

    if (groupType === ApprovalGroupType.REPORTING_AUTHORITY) {
      if (!requester.reportingManagerId) {
        throw new BadRequestException(
          'Cannot route to Reporting Authority: the requester does not have a reporting manager assigned. ' +
            'Please assign a reporting manager before submitting this request.',
        );
      }
      return [requester.reportingManagerId];
    }

    if (groupType === ApprovalGroupType.FUNCTIONAL_AUTHORITY) {
      if (!requester.functionalManagerId) {
        throw new BadRequestException(
          'Cannot route to Functional Authority: the requester does not have a functional manager assigned. ' +
            'Please assign a functional manager before submitting this request.',
        );
      }
      return [requester.functionalManagerId];
    }

    return group.memberIds ?? [];
  }
}
