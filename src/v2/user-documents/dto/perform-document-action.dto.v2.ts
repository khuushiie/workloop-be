import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { WorkflowDecision } from '../../common/constants/workflow.constants';

/**
 * DTO for approving or rejecting a document change request.
 */
export class PerformDocumentActionDtoV2 {
  @ApiProperty({
    description: 'Decision: approved or rejected',
    enum: [WorkflowDecision.APPROVED, WorkflowDecision.REJECTED],
  })
  @IsEnum([WorkflowDecision.APPROVED, WorkflowDecision.REJECTED])
  @IsNotEmpty()
  decision!: WorkflowDecision.APPROVED | WorkflowDecision.REJECTED;

  @ApiPropertyOptional({ description: 'Optional remarks / rejection reason' })
  @IsString()
  @IsOptional()
  remarks?: string;
}
