import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { Transform } from 'class-transformer';
import { PaginationQueryDto } from '../../common/dto/query.dto';
import { AuditEntity } from '../enums/audit-entity.enum';

export class AuditLogQueryDtoV2 extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Free-text search across action, details, and user name',
    example: 'license',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => value?.trim())
  search?: string;

  @ApiPropertyOptional({
    description: 'Filter by entity / category',
    enum: AuditEntity,
    example: AuditEntity.LICENSE,
  })
  @IsOptional()
  @IsEnum(AuditEntity)
  entity?: AuditEntity;

  @ApiPropertyOptional({
    description: 'Organization ID (SuperAdmin only; org users use their org)',
  })
  @IsOptional()
  @IsString()
  organizationId?: string;
}
