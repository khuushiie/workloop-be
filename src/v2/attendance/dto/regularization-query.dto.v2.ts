import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { Transform } from 'class-transformer';
import { SearchQueryDto } from '../../common/dto';
import { ToOptionalDate } from '../../common/decorators/to-date.decorator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';
import { WorkflowQueryStatus } from '../../common/constants/workflow.constants';

/**
 * Query DTO for filtering regularization requests
 */
export class RegularizationQueryDtoV2 extends SearchQueryDto {
  @ApiPropertyOptional({
    description:
      'Filter by workflow status category. "pending" = awaiting approval, "history" = completed (approved/rejected/cancelled/pulled-back).',
    enum: WorkflowQueryStatus,
    example: WorkflowQueryStatus.PENDING,
  })
  @IsOptional()
  @IsEnum(WorkflowQueryStatus)
  status?: WorkflowQueryStatus;

  @ApiPropertyOptional({
    description: 'Filter by regularization type (ObjectId from master config)',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  regularizationType?: string;

  @ApiPropertyOptional({
    description: 'Filter by date from (UTC)',
    example: '2026-01-01T00:00:00.000Z',
  })
  @IsOptional()
  @ToOptionalDate()
  dateFrom?: Date;

  @ApiPropertyOptional({
    description: 'Filter by date to (UTC)',
    example: '2026-01-31T23:59:59.999Z',
  })
  @IsOptional()
  @ToOptionalDate()
  dateTo?: Date;

  @ApiPropertyOptional({
    description: 'Filter by department (ObjectId from master config, department category)',
    example: '507f1f77bcf86cd799439012',
  })
  @IsOptional()
  @IsObjectId()
  department?: string;

  @ApiPropertyOptional({
    description: 'If true, returns only reportees data (for managers)',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  reporteesOnly?: boolean;
}
