import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsMongoId, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * DTO for filtering user documents (admin list, self list, admin approval list).
 */
export class UserDocumentFilterDtoV2 {
  @ApiPropertyOptional({ description: 'Filter by document status' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ description: 'Filter by document type ID' })
  @IsOptional()
  @IsMongoId()
  documentTypeId?: string;

  @ApiPropertyOptional({ description: 'Page number', default: 1 })
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @ApiPropertyOptional({ description: 'Items per page', default: 10 })
  @IsOptional()
  @Type(() => Number)
  limit?: number;
}

export class AdminDocumentApprovalFilterDtoV2 {
  @ApiPropertyOptional({
    description: 'Filter: pending | history',
    enum: ['pending', 'history'],
  })
  @IsOptional()
  @IsEnum(['pending', 'history'])
  status?: 'pending' | 'history';

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  limit?: number;
}
