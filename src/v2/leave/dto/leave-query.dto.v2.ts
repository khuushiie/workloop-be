import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { Transform } from 'class-transformer';
import { SearchQueryDto } from '../../common/dto';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';
import { ToOptionalDate } from '../../common/decorators/to-date.decorator';
import { WorkflowQueryStatus } from '../../common/constants/workflow.constants';

/**
 * Query DTO for filtering leave requests
 */
export class LeaveQueryDtoV2 extends SearchQueryDto {
  @ApiPropertyOptional({
    description:
      'Filter by workflow status category. "pending" = awaiting approval (pending_seq_*), "history" = completed (approved/rejected/cancelled/pulled-back).',
    enum: WorkflowQueryStatus,
    example: WorkflowQueryStatus.PENDING,
  })
  @IsOptional()
  @IsEnum(WorkflowQueryStatus)
  status?: WorkflowQueryStatus;

  @ApiPropertyOptional({
    description: 'Filter by leave type ObjectId',
    example: '507f1f77bcf86cd799439012',
  })
  @IsOptional()
  @IsObjectId()
  leaveType?: string;

  @ApiPropertyOptional({
    description:
      'Filter by department (ObjectId from master config). Returns leave requests of users in this department.',
    example: '507f1f77bcf86cd799439013',
  })
  @IsOptional()
  @IsObjectId()
  department?: string;

  @ApiPropertyOptional({
    description: 'Filter leaves starting from this date (UTC)',
    example: '2026-01-01T00:00:00.000Z',
  })
  @IsOptional()
  @ToOptionalDate()
  startDate?: Date;

  @ApiPropertyOptional({
    description: 'Filter leaves ending before this date (UTC)',
    example: '2026-01-31T23:59:59.999Z',
  })
  @IsOptional()
  @ToOptionalDate()
  endDate?: Date;

  @ApiPropertyOptional({
    description: 'If true, returns only reportees data (for managers)',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  reporteesOnly?: boolean;
}

/**
 * Query DTO for leave balance
 */
export class LeaveBalanceQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Filter by specific leave type',
    example: '507f1f77bcf86cd799439012',
  })
  @IsOptional()
  @IsObjectId()
  leaveType?: string;

  @ApiPropertyOptional({
    description: 'Year for balance calculation',
    example: 2026,
  })
  @IsOptional()
  @Transform(({ value }) => parseInt(value, 10))
  year?: number;
}
