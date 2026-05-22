import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsMongoId, IsNotEmpty, IsObject, IsOptional, IsString } from 'class-validator';

/**
 * DTO for initializing a new workflow instance
 */
export class InitializeWorkflowDtoV2 {
  @ApiProperty({
    description: 'Module ID from PermissionV2',
    example: '507f1f77bcf86cd799439011',
  })
  @IsMongoId()
  @IsNotEmpty()
  moduleId!: string;

  @ApiProperty({
    description: 'ID of the request (leave request ID, regularization ID, etc.)',
    example: '507f1f77bcf86cd799439011',
  })
  @IsString()
  @IsNotEmpty()
  requestId!: string;

  @ApiProperty({
    description: 'ID of the user who submitted the request',
    example: '507f1f77bcf86cd799439012',
  })
  @IsString()
  @IsNotEmpty()
  requesterId!: string;

  @ApiPropertyOptional({
    description: 'Additional metadata to store with the workflow instance',
    example: { leaveType: 'earned_leave', days: 2 },
  })
  @IsObject()
  @IsOptional()
  metadata?: Record<string, unknown>;
}
