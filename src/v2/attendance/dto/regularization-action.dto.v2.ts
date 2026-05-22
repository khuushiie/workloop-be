import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { WorkflowDecision } from '../../common/constants';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

/**
 * DTO for performing an action on a regularization request
 */
export class RegularizationActionDtoV2 {
  @ApiProperty({
    description: 'Decision to make on the regularization request',
    enum: [WorkflowDecision.APPROVED, WorkflowDecision.REJECTED],
  })
  @IsNotEmpty()
  @IsEnum([WorkflowDecision.APPROVED, WorkflowDecision.REJECTED])
  decision!: WorkflowDecision.APPROVED | WorkflowDecision.REJECTED;

  @ApiPropertyOptional({
    description: 'Remarks/comments for the action (required for rejection)',
    example: 'Time does not match with building entry logs',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

/**
 * DTO for batch action on multiple regularization requests
 */
export class BatchRegularizationActionDtoV2 {
  @ApiProperty({
    description: 'Array of regularization request IDs',
    example: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'],
  })
  @IsNotEmpty()
  @IsArray()
  @IsObjectId({ each: true })
  ids!: string[];

  @ApiProperty({
    description: 'Decision to make on the regularization requests',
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
 * DTO for cancelling/pulling back a regularization request
 */
export class CancelRegularizationDtoV2 {
  @ApiPropertyOptional({
    description: 'Reason for cancellation',
    example: 'Found the correct checkout time',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
