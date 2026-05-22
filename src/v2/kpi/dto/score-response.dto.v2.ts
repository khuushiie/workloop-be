import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ApprovalStatusV2 } from '../schemas';

export class KpiCompletionItemResponseDtoV2 {
  @ApiProperty({
    description: 'KPI ID',
    example: '507f1f77bcf86cd799439011',
  })
  kpiId!: string;

  @ApiPropertyOptional({
    description: 'KPI code',
    example: 'KPI001',
  })
  kpiCode?: string;

  @ApiPropertyOptional({
    description: 'KPI name',
    example: 'Complete Code Reviews',
  })
  kpiName?: string;

  @ApiProperty({
    description: 'Whether this KPI is completed',
    example: true,
  })
  isCompleted!: boolean;
}

export class ScoreResponseDtoV2 {
  @ApiProperty({
    description: 'Score ID',
    example: '507f1f77bcf86cd799439011',
  })
  id!: string;

  @ApiProperty({
    description: 'Organization ID this score belongs to',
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

  @ApiProperty({
    description: 'KPI completion status',
    type: [KpiCompletionItemResponseDtoV2],
  })
  kpiCompletionStatus!: KpiCompletionItemResponseDtoV2[];

  @ApiProperty({
    description: 'Points earned',
    example: 8,
  })
  pointsEarned!: number;

  @ApiProperty({
    description: 'Period identifier',
    example: '2026-W05',
  })
  period!: string;

  @ApiProperty({
    description: 'Period start date',
    example: '2026-02-03T00:00:00.000Z',
  })
  periodStart!: Date;

  @ApiProperty({
    description: 'Period end date',
    example: '2026-02-09T23:59:59.999Z',
  })
  periodEnd!: Date;

  @ApiPropertyOptional({
    description: 'Comment',
    example: 'Great progress this week!',
  })
  comment?: string;

  @ApiProperty({
    description: 'Approval status',
    example: ApprovalStatusV2.PENDING,
    enum: ApprovalStatusV2,
  })
  approvalStatus!: ApprovalStatusV2;

  @ApiPropertyOptional({
    description: 'Approved by user ID',
    example: '507f1f77bcf86cd799439014',
  })
  approvedById?: string;

  @ApiPropertyOptional({
    description: 'Approver name',
    example: 'Jane Smith',
  })
  approverName?: string;

  @ApiPropertyOptional({
    description: 'Approval timestamp',
    example: '2026-02-10T10:00:00.000Z',
  })
  approvedAt?: Date;

  @ApiProperty({
    description: 'Creation timestamp',
    example: '2026-02-09T15:00:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Last update timestamp',
    example: '2026-02-09T15:00:00.000Z',
  })
  updatedAt!: Date;
}
