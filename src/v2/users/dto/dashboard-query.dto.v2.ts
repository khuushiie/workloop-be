import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional } from 'class-validator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

/**
 * Query DTO for dashboard endpoints.
 * organizationId: When provided, scope data to this organization only. When null/omitted, show all records (SuperAdmin view).
 */
export class DashboardQueryDtoV2 {
  @ApiPropertyOptional({
    description:
      'Filter by organization ID. When provided, returns only organization-scoped data. When null/omitted, returns all records (SuperAdmin).',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  organizationId?: string | null;
}
