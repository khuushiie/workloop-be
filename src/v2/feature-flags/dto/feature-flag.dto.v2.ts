import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { FeatureFlagCategory } from '../../common/constants';

/**
 * DTO for creating a new feature flag
 */
export class CreateFeatureFlagDtoV2 {
  @ApiProperty({
    description: 'Unique key for the feature flag (camelCase, no spaces)',
    example: 'showNewDashboard',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  @Matches(/^[a-z][a-zA-Z0-9_]*$/, {
    message:
      'Key must start with lowercase letter and contain only letters, numbers, and underscores',
  })
  key!: string;

  @ApiProperty({
    description: 'Human-readable name for the feature flag',
    example: 'Show New Dashboard',
  })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional({
    description: 'Whether the feature flag is enabled',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({
    description: 'Description of what this feature flag controls',
    example: 'Enables the new redesigned dashboard for users',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({
    description: 'Category for grouping feature flags',
    enum: FeatureFlagCategory,
    default: FeatureFlagCategory.UI_VISIBILITY,
  })
  @IsOptional()
  @IsEnum(FeatureFlagCategory)
  category?: FeatureFlagCategory;
}

/**
 * DTO for updating a feature flag
 */
export class UpdateFeatureFlagDtoV2 extends PartialType(CreateFeatureFlagDtoV2) {}

/**
 * Query DTO for listing feature flags
 */
export class FeatureFlagQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Search term for key, name, or description',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Filter by category',
    enum: FeatureFlagCategory,
  })
  @IsOptional()
  @IsEnum(FeatureFlagCategory)
  category?: FeatureFlagCategory;

  @ApiPropertyOptional({
    description: 'Filter by enabled status',
  })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({
    description: 'Page number (1-indexed)',
    default: 1,
  })
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({
    description: 'Items per page',
    default: 20,
  })
  @IsOptional()
  limit?: number;
}

/**
 * Response DTO for a single feature flag
 */
export class FeatureFlagResponseDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  id!: string;

  @ApiProperty({ example: 'showKpis' })
  key!: string;

  @ApiProperty({ example: 'Show KPIs' })
  name!: string;

  @ApiProperty({ example: true })
  enabled!: boolean;

  @ApiPropertyOptional({
    example: 'Controls visibility of KPI components',
  })
  description?: string;

  @ApiProperty({ enum: FeatureFlagCategory })
  category!: FeatureFlagCategory;

  @ApiProperty()
  updatedAt!: Date;
}

/**
 * Response DTO for feature flag list with pagination
 */
export class FeatureFlagListResponseDtoV2 {
  @ApiProperty({ type: [FeatureFlagResponseDtoV2] })
  data!: FeatureFlagResponseDtoV2[];

  @ApiProperty({
    example: {
      page: 1,
      limit: 20,
      total: 50,
      totalPages: 3,
    },
  })
  pagination!: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

/**
 * Response for bulk status check
 */
export class BulkFeatureFlagStatusDtoV2 {
  @ApiProperty({
    description: 'Map of feature flag keys to their enabled status',
    example: { showKpis: true, showTimesheet: false },
  })
  flags!: Record<string, boolean>;
}
