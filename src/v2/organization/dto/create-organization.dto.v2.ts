import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PointOfContactDtoV2 } from './point-of-contact.dto.v2';
import { AddressDtoV2 } from './address.dto.v2';
import { LocationConfigDtoV2 } from './location-config.dto.v2';
import { IsObjectId, IsObjectIdArray } from '../../common';
import {
  MIN_LICENSES_PER_PLAN,
  SubscriptionPlanType,
} from '../../common/constants/subscription-plan.constants';

export class CreateOrganizationDtoV2 {
  @ApiProperty({
    description: 'Organization name',
    example: 'Acme Corporation',
  })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({
    description: 'Unique 3–9 character org code (alphanumeric). Used in URL subdomain and lookups.',
    example: 'ACME',
    minLength: 3,
    maxLength: 9,
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(9)
  code!: string;

  @ApiPropertyOptional({
    description: 'Optional tagline displayed on auth/login pages',
    example: 'Great Innovations Ahead',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  tagline?: string;

  @ApiProperty({
    description: 'Organization contact email',
    example: 'contact@acme.com',
  })
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @ApiPropertyOptional({
    description: 'Organization website',
    example: 'https://acme.com',
  })
  @IsOptional()
  @IsUrl()
  @IsString()
  website?: string;

  @ApiProperty({
    description:
      'MasterConfig ObjectId for organization status (categoryCode: organization_status)',
    example: '60d5ecb8b392d70f0069b2b5',
  })
  @IsNotEmpty()
  @IsObjectId()
  status!: string;

  @ApiPropertyOptional({
    description: 'Point of contact (poc)',
    type: PointOfContactDtoV2,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => PointOfContactDtoV2)
  poc?: PointOfContactDtoV2;

  @ApiPropertyOptional({
    description: 'Address',
    type: AddressDtoV2,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => AddressDtoV2)
  address?: AddressDtoV2;

  @ApiPropertyOptional({
    description: 'Array of Permission IDs to associate with this organization',
    example: ['60d5ecb8b392d70f0069b2b5'],
    type: [String],
  })
  @IsOptional()
  @IsObjectIdArray()
  permissions?: string[];

  @ApiProperty({
    description: 'Subscription plan type. Determines cost per developer; license count is dynamic.',
    enum: SubscriptionPlanType,
    example: SubscriptionPlanType.STARTER,
  })
  @IsOptional()
  @IsEnum(SubscriptionPlanType)
  subscriptionPlan?: SubscriptionPlanType;

  @ApiProperty({
    description: 'Purchased license seats (minimum 20; admins can add more later).',
    example: 20,
    minimum: 20,
  })
  @IsInt()
  @Min(MIN_LICENSES_PER_PLAN)
  @Type(() => Number)
  userLimit!: number;

  @ApiProperty({
    description: 'Prefix for auto-generated employee IDs (e.g. "EMP" yields EMP001, EMP002).',
    example: 'EMP',
  })
  @IsString()
  @IsNotEmpty()
  employeeIdFormat!: string;

  @ApiPropertyOptional({
    description:
      'Organization logo/image URL from S3 (e.g. from POST /v2/files/upload/organization-logo).',
    example: 'https://bucket.s3.region.amazonaws.com/organization_images/1234567890-abc.png',
  })
  @IsOptional()
  @IsString()
  logo?: string;

  @ApiPropertyOptional({
    description: 'Office location geofence configuration for check-in enforcement',
    type: LocationConfigDtoV2,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => LocationConfigDtoV2)
  locationConfig?: LocationConfigDtoV2;
}
