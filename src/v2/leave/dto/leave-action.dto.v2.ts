import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { WorkflowDecision } from '../../common/constants';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

/**
 * DTO for performing an action on a leave request
 */
export class LeaveActionDtoV2 {
  @ApiProperty({
    description: 'Decision to make on the leave request',
    enum: [WorkflowDecision.APPROVED, WorkflowDecision.REJECTED],
  })
  @IsNotEmpty()
  @IsEnum([WorkflowDecision.APPROVED, WorkflowDecision.REJECTED])
  decision!: WorkflowDecision.APPROVED | WorkflowDecision.REJECTED;

  @ApiPropertyOptional({
    description: 'Remarks/comments for the action (required for rejection)',
    example: 'Team already has 2 people on leave',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

/**
 * DTO for batch action on multiple leave requests
 */
export class BatchLeaveActionDtoV2 {
  @ApiProperty({
    description: 'Array of leave request IDs',
    example: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'],
  })
  @IsNotEmpty()
  @IsArray()
  @IsObjectId({ each: true })
  ids!: string[];

  @ApiProperty({
    description: 'Decision to make on the leave requests',
    enum: [WorkflowDecision.APPROVED, WorkflowDecision.REJECTED],
  })
  @IsNotEmpty()
  @IsEnum([WorkflowDecision.APPROVED, WorkflowDecision.REJECTED])
  decision!: WorkflowDecision.APPROVED | WorkflowDecision.REJECTED;

  @ApiPropertyOptional({
    description: 'Remarks/comments for the action (required for rejection)',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

/**
 * DTO for cancelling/pulling back a leave request
 */
export class CancelLeaveRequestDtoV2 {
  @ApiPropertyOptional({
    description: 'Reason for cancellation',
    example: 'Plans changed',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
