import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AssignmentStatusV2 } from '../schemas';

export class AssignmentResponseDtoV2 {
  @ApiProperty({
    description: 'Assignment ID',
    example: '507f1f77bcf86cd799439011',
  })
  id!: string;

  @ApiProperty({
    description: 'Organization ID this assignment belongs to',
    example: '507f1f77bcf86cd799439015',
  })
  organizationId!: string;

  @ApiProperty({
    description: 'User ID',
    example: '507f1f77bcf86cd799439012',
  })
  userId!: string;

  @ApiPropertyOptional({
    description: 'User full name',
    example: 'John Doe',
  })
  userName?: string;

  @ApiPropertyOptional({
    description: 'User email',
    example: 'john.doe@company.com',
  })
  userEmail?: string;

  @ApiProperty({
    description: 'KPI Set ID',
    example: '507f1f77bcf86cd799439013',
  })
  setId!: string;

  @ApiPropertyOptional({
    description: 'KPI Set code',
    example: 'SET-W-001',
  })
  setCode?: string;

  @ApiPropertyOptional({
    description: 'KPI Set name',
    example: 'Developer Weekly Goals',
  })
  setName?: string;

  @ApiPropertyOptional({
    description: 'KPI Set timeline',
    example: 'WEEKLY',
  })
  timeline?: string;

  @ApiProperty({
    description: 'Assignment status',
    example: AssignmentStatusV2.ACTIVE,
    enum: AssignmentStatusV2,
  })
  status!: AssignmentStatusV2;

  @ApiProperty({
    description: 'Assigned date',
    example: '2026-02-03T10:00:00.000Z',
  })
  assignedDate!: Date;

  @ApiPropertyOptional({
    description: 'Assigned by user ID',
    example: '507f1f77bcf86cd799439014',
  })
  assignedBy?: string;

  @ApiProperty({
    description: 'Creation timestamp',
    example: '2026-02-03T10:00:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Last update timestamp',
    example: '2026-02-03T10:00:00.000Z',
  })
  updatedAt!: Date;
}
