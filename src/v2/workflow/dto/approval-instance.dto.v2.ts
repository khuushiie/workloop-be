import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { WorkflowDecision } from '../../common/constants/workflow.constants';

/**
 * Response DTO for an approval step
 */
export class ApprovalStepResponseDtoV2 {
  @ApiProperty({ description: 'Step sequence number', example: 1 })
  sequence!: number;

  @ApiPropertyOptional({
    description: 'Approval group ID (omitted when no group applies)',
  })
  groupId?: string;

  @ApiPropertyOptional({ description: 'Approval group name' })
  groupName?: string;

  @ApiPropertyOptional({
    description: 'ID of the actor who acted on this step',
  })
  actorId?: string;

  @ApiPropertyOptional({
    description: 'Name of the actor who acted on this step',
  })
  actorName?: string;

  @ApiProperty({
    enum: WorkflowDecision,
    description: 'Decision made on this step',
    example: WorkflowDecision.PENDING,
  })
  decision!: WorkflowDecision;

  @ApiProperty({
    description: 'Whether this step can be skipped',
  })
  canBeSkipped!: boolean;

  @ApiPropertyOptional({ description: 'When the decision was made' })
  decidedAt?: Date;

  @ApiPropertyOptional({ description: 'Remarks provided with the decision' })
  remarks?: string;
}

/**
 * Response DTO for an approval instance
 */
export class ApprovalInstanceResponseDtoV2 {
  @ApiProperty({ description: 'Approval instance ID' })
  id!: string;

  @ApiProperty({ description: 'Module ID (from PermissionV2)' })
  moduleId!: string;

  @ApiProperty({ description: 'ID of the associated request' })
  requestId!: string;

  @ApiProperty({ description: 'ID of the user who submitted the request' })
  requesterId!: string;

  @ApiProperty({
    description: 'Approval steps',
    type: [ApprovalStepResponseDtoV2],
  })
  steps!: ApprovalStepResponseDtoV2[];

  @ApiProperty({
    description: 'Current status string',
    example: 'pending_seq_1',
  })
  status!: string;

  @ApiProperty({
    description: 'Human-readable status label',
    example: 'Pending with Finance Approvers',
  })
  statusLabel!: string;

  @ApiProperty({ description: 'Current step sequence number', example: 1 })
  currentSequence!: number;

  @ApiProperty({
    description: 'IDs of users who can currently act',
    type: [String],
  })
  currentActorIds!: string[];

  @ApiProperty({ description: 'Whether admin can approve mid-flow' })
  canAdminApproveMidFlow!: boolean;

  @ApiProperty({ description: 'Whether the workflow is completed' })
  isCompleted!: boolean;

  @ApiProperty({ description: 'Whether the request was rejected' })
  isRejected!: boolean;

  @ApiPropertyOptional({ description: 'When the workflow was completed' })
  completedAt?: Date;

  @ApiPropertyOptional({ description: 'Additional metadata' })
  metadata?: Record<string, unknown>;

  @ApiProperty({ description: 'When the instance was created' })
  createdAt!: Date;

  @ApiProperty({ description: 'When the instance was last updated' })
  updatedAt!: Date;
}

/**
 * Response DTO for workflow status (minimal info for domain modules)
 */
export class WorkflowStatusResponseDtoV2 {
  @ApiProperty({
    description: 'Current status string',
  })
  status!: string;

  @ApiProperty({ description: 'Human-readable status label' })
  statusLabel!: string;

  @ApiProperty({
    description: 'IDs of users who can currently act',
    type: [String],
  })
  currentActorIds!: string[];

  @ApiProperty({ description: 'Whether the workflow is completed' })
  isCompleted!: boolean;

  @ApiProperty({ description: 'Whether the request was rejected' })
  isRejected!: boolean;
}
