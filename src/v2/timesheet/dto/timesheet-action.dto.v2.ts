import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { WorkflowDecision } from '../../common/constants';

/**
 * DTO for approve/reject action on a timesheet
 */
export class TimesheetActionDtoV2 {
  @ApiProperty({
    description: 'Decision on the timesheet',
    enum: [WorkflowDecision.APPROVED, WorkflowDecision.REJECTED],
  })
  @IsEnum([WorkflowDecision.APPROVED, WorkflowDecision.REJECTED])
  decision!: WorkflowDecision.APPROVED | WorkflowDecision.REJECTED;

  @ApiPropertyOptional({
    description: 'Remarks or rejection reason (recommended for rejection)',
    example: 'Hours do not match project allocation',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}
