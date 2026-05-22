import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { WorkflowDecision } from '../../common/constants/workflow.constants';

/**
 * Response DTO for an approval action (from approval instance steps)
 * This represents action history derived from approval instance steps.
 * Uses groupId instead of WorkflowRole.
 */
export class ApprovalActionResponseDtoV2 {
  @ApiProperty({
    description: 'Action ID (not used, kept for API compatibility)',
  })
  id!: string;

  @ApiProperty({ description: 'ID of the approval instance' })
  approvalInstanceId!: string;

  @ApiProperty({ description: 'Module ID (from PermissionV2)' })
  moduleId!: string;

  @ApiProperty({ description: 'ID of the request' })
  requestId!: string;

  @ApiProperty({ description: 'Step sequence this action was for' })
  stepSequence!: number;

  @ApiPropertyOptional({
    description: 'Group ID of the step (omitted when no approval group)',
  })
  groupId?: string;

  @ApiPropertyOptional({
    description: 'Group name of the step',
  })
  groupName?: string;

  @ApiProperty({ description: 'ID of the actor' })
  actorId!: string;

  @ApiProperty({ description: 'Name of the actor' })
  actorName!: string;

  @ApiProperty({
    enum: WorkflowDecision,
    description: 'Decision made',
  })
  decision!: WorkflowDecision;

  @ApiProperty({
    description: 'Status after this action',
  })
  statusAfter!: string;

  @ApiPropertyOptional({ description: 'Remarks provided' })
  remarks?: string;

  @ApiProperty({ description: 'When the action was performed' })
  createdAt!: Date;
}
