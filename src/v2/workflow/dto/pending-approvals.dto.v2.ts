import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsMongoId, IsOptional } from 'class-validator';

/**
 * Query DTO for fetching pending approvals
 */
export class PendingApprovalsQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Filter by module ID from PermissionV2',
    example: '507f1f77bcf86cd799439011',
  })
  @IsMongoId()
  @IsOptional()
  moduleId?: string;
}
