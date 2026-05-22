import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString } from 'class-validator';
import { WorkflowQueryStatus } from '../../common/constants/workflow.constants';

export class FilterGameBookingDtoV2 {
  @ApiPropertyOptional({
    description:
      'Filter by workflow status category. "pending" = awaiting approval (pending_seq_*), "history" = completed (approved/rejected/cancelled/pulled-back).',
    enum: WorkflowQueryStatus,
    example: WorkflowQueryStatus.PENDING,
  })
  @IsOptional()
  @IsEnum(WorkflowQueryStatus)
  status?: WorkflowQueryStatus;

  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsString()
  gameId?: string;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  /** Free-text search across game name or user name */
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  limit?: number;
}
