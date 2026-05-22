import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PointOfContactDtoV2 } from './point-of-contact.dto.v2';
import { AddressDtoV2 } from './address.dto.v2';
import { LocationConfigDtoV2 } from './location-config.dto.v2';

export class OrganizationListItemDtoV2 {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({
    description: 'Unique 3–4 character org code (used in URL subdomain and lookups)',
    example: 'ACME',
  })
  code!: string;

  @ApiPropertyOptional({
    description: 'Tagline displayed on auth/login pages',
    example: 'Great Innovations Ahead',
  })
  tagline?: string | null;

  @ApiProperty()
  email!: string;

  @ApiPropertyOptional()
  website?: string;

  @ApiProperty()
  status!: string;

  @ApiPropertyOptional({
    type: PointOfContactDtoV2,
    description: 'POC (point of contact)',
  })
  poc?: PointOfContactDtoV2;

  @ApiPropertyOptional({ type: AddressDtoV2 })
  address?: AddressDtoV2;

  @ApiProperty()
  createdAt!: string;

  @ApiPropertyOptional()
  updatedAt?: string;

  @ApiProperty({
    description: 'Array of associated Permission IDs',
    type: [String],
  })
  permissions!: string[];

  @ApiPropertyOptional({
    description:
      'Purchased license seats (minimum 20; can be increased by org admin). null if not set.',
    example: 40,
  })
  userLimit?: number | null;

  @ApiPropertyOptional({
    description: 'Subscription plan type (STARTER, GROWTH, ENTERPRISE).',
    example: 'STARTER',
  })
  subscriptionPlan?: string | null;

  @ApiPropertyOptional({
    description:
      'Current number of users in this organization. Only present in get-by-id response.',
    example: 42,
  })
  currentUserCount?: number;

  @ApiPropertyOptional({
    description: 'Prefix for auto-generated employee IDs (e.g. "EMP" yields EMP001, EMP002).',
    example: 'EMP',
  })
  employeeIdFormat?: string | null;

  @ApiPropertyOptional({
    description: 'Organization logo/image URL (from S3).',
    example: 'https://bucket.s3.region.amazonaws.com/organization_images/logo.png',
  })
  logo?: string | null;

  @ApiPropertyOptional({
    description: 'Office location geofence configuration for check-in enforcement',
    type: LocationConfigDtoV2,
  })
  locationConfig?: LocationConfigDtoV2 | null;
}

export class OrganizationDetailDtoV2 extends OrganizationListItemDtoV2 {}

export class PaginationMetaDtoV2 {
  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;

  @ApiProperty({ example: 50 })
  total!: number;

  @ApiProperty({ example: 5 })
  totalPages!: number;
}

export class OrganizationListResponseDtoV2 {
  @ApiProperty({
    type: [OrganizationListItemDtoV2],
    description: 'List of organizations',
  })
  data!: OrganizationListItemDtoV2[];

  @ApiProperty({
    type: PaginationMetaDtoV2,
    description: 'Pagination metadata',
  })
  pagination!: PaginationMetaDtoV2;
}

export class OrganizationStatsResponseDtoV2 {
  @ApiProperty({
    description: 'Total number of organizations (excluding soft-deleted)',
  })
  total!: number;

  @ApiProperty({ description: 'Number of active organizations' })
  active!: number;

  @ApiProperty({ description: 'Number of inactive organizations' })
  inactive!: number;
}

export class OrganizationPocItemDtoV2 {
  @ApiProperty({ description: 'POC ID (or fallback to Organization ID)' })
  id!: string;

  @ApiProperty({ description: 'POC display name (for dropdown)' })
  name!: string;
}

export class OrganizationPocListResponseDtoV2 {
  @ApiProperty({
    type: [OrganizationPocItemDtoV2],
    description: 'Array of POC dropdown items (id and name only)',
  })
  data!: OrganizationPocItemDtoV2[];
}

export class OrganizationFilterItemDtoV2 {
  @ApiProperty({ description: 'Organization name' })
  organizationName!: string;

  @ApiProperty({ description: 'Organization ID (ObjectId as string)' })
  id!: string;
}

export class OrganizationFilterListResponseDtoV2 {
  @ApiProperty({
    type: [OrganizationFilterItemDtoV2],
    description: 'List of all organizations (id and name only, no pagination)',
  })
  data!: OrganizationFilterItemDtoV2[];
}
