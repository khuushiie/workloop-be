import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { WorkflowDecision } from '../../common/constants/workflow.constants';

/**
 * DTO for performing an action on a workflow (approve/reject/cancel)
 */
export class PerformActionDtoV2 {
  @ApiProperty({
    description: 'Module ID from PermissionV2',
    example: '507f1f77bcf86cd799439011',
  })
  @IsString()
  @IsNotEmpty()
  moduleId!: string;

  @ApiProperty({
    description: 'ID of the request',
    example: '507f1f77bcf86cd799439011',
  })
  @IsString()
  @IsNotEmpty()
  requestId!: string;

  @ApiProperty({
    description: 'ID of the user performing the action',
    example: '507f1f77bcf86cd799439012',
  })
  @IsString()
  @IsNotEmpty()
  actorId!: string;

  @ApiProperty({
    enum: [WorkflowDecision.APPROVED, WorkflowDecision.REJECTED, WorkflowDecision.CANCELLED],
    description: 'Decision being made',
    example: WorkflowDecision.APPROVED,
  })
  @IsEnum(WorkflowDecision)
  @IsNotEmpty()
  decision!: WorkflowDecision;

  @ApiPropertyOptional({
    description: 'Optional remarks/comments for the action',
    example: 'Approved as requested',
  })
  @IsString()
  @IsOptional()
  remarks?: string;
}

/**
 * Body DTO for the action endpoint (subset of PerformActionDtoV2)
 * moduleId and requestId come from URL params
 */
export class ActionBodyDtoV2 {
  @ApiProperty({
    enum: [WorkflowDecision.APPROVED, WorkflowDecision.REJECTED, WorkflowDecision.CANCELLED],
    description: 'Decision being made',
    example: WorkflowDecision.APPROVED,
  })
  @IsEnum(WorkflowDecision)
  @IsNotEmpty()
  decision!: WorkflowDecision;

  @ApiPropertyOptional({
    description: 'Optional remarks/comments for the action',
    example: 'Approved as requested',
  })
  @IsString()
  @IsOptional()
  remarks?: string;
}
