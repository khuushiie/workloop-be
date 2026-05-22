import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches } from 'class-validator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

/**
 * Query DTO for GET /v2/users/dashboard/celebrations
 * date: optional YYYY-MM-DD; defaults to today (UTC).
 * organizationId: When provided, scope to this organization. When null/omitted, show all records.
 */
export class CelebrationsQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Date to check for birthdays and anniversaries (YYYY-MM-DD). Default: today UTC.',
    example: '2026-02-11',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'date must be YYYY-MM-DD',
  })
  date?: string;

  @ApiPropertyOptional({
    description:
      'Filter by organization ID. When provided, returns only organization-scoped data. When null/omitted, returns all records (SuperAdmin).',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  organizationId?: string | null;
}
