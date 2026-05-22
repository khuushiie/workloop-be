import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PointOfContactOptionalDtoV2 } from './point-of-contact.dto.v2';
import { AddressOptionalDtoV2 } from './address.dto.v2';
import { LocationConfigDtoV2 } from './location-config.dto.v2';
import { IsObjectId, IsObjectIdArray } from '../../common';
import {
  MIN_LICENSES_PER_PLAN,
  SubscriptionPlanType,
} from '../../common/constants/subscription-plan.constants';

export class UpdateOrganizationDtoV2 {
  @ApiPropertyOptional({ description: 'Organization name' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({
    description: 'Unique 3–9 character org code (alphanumeric). Used in URL subdomain and lookups.',
    example: 'ACME',
    minLength: 3,
    maxLength: 9,
  })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(9)
  code?: string;

  @ApiPropertyOptional({
    description: 'Optional tagline displayed on auth/login pages',
    example: 'Great Innovations Ahead',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  tagline?: string | null;

  @ApiPropertyOptional({ description: 'Organization contact email' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ description: 'Organization website' })
  @IsOptional()
  @IsUrl()
  @IsString()
  website?: string;

  @ApiPropertyOptional({
    description:
      'MasterConfig ObjectId for organization status (categoryCode: organization_status)',
    example: '60d5ecb8b392d70f0069b2b5',
  })
  @IsOptional()
  @IsObjectId()
  status?: string;

  @ApiPropertyOptional({
    description: 'Point of contact (poc)',
    type: PointOfContactOptionalDtoV2,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => PointOfContactOptionalDtoV2)
  poc?: PointOfContactOptionalDtoV2;

  @ApiPropertyOptional({
    description: 'Address',
    type: AddressOptionalDtoV2,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => AddressOptionalDtoV2)
  address?: AddressOptionalDtoV2;

  @ApiPropertyOptional({
    description: 'Array of associated Permission IDs',
    example: ['60d5ecb8b392d70f0069b2b5'],
    type: [String],
  })
  @IsOptional()
  @IsObjectIdArray()
  permissions?: string[];

  @ApiPropertyOptional({
    description: 'Subscription plan type. Determines cost per developer; license count is dynamic.',
    enum: SubscriptionPlanType,
    example: SubscriptionPlanType.STARTER,
  })
  @IsOptional()
  @IsEnum(SubscriptionPlanType)
  subscriptionPlan?: SubscriptionPlanType;

  @ApiPropertyOptional({
    description: 'Purchased license seats (minimum 20 when set). null = unchanged.',
    example: 40,
    minimum: 20,
  })
  @IsOptional()
  @IsInt()
  @Min(MIN_LICENSES_PER_PLAN)
  @Type(() => Number)
  userLimit?: number;

  @ApiPropertyOptional({
    description:
      'Prefix for auto-generated employee IDs (e.g. "EMP" yields EMP001, EMP002). null = no auto-generation.',
    example: 'EMP',
  })
  @IsOptional()
  @IsString()
  employeeIdFormat?: string | null;

  @ApiPropertyOptional({
    description:
      'Organization logo/image URL from S3 (e.g. from POST /v2/files/upload/organization-logo). null = remove logo.',
    example: 'https://bucket.s3.region.amazonaws.com/organization_images/1234567890-abc.png',
  })
  @IsOptional()
  @IsString()
  logo?: string | null;

  @ApiPropertyOptional({
    description: 'Office location geofence configuration for check-in enforcement',
    type: LocationConfigDtoV2,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => LocationConfigDtoV2)
  locationConfig?: LocationConfigDtoV2;
}
