import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { WeekOffConfig } from '../../../common/week-off';

/**
 * Slim response for GET /v2/users/me only.
 * Contains basic user info plus reporting and functional manager names.
 */
export class CurrentUserMeDtoV2 {
  @ApiProperty({ example: '68b53d8421f34a58b62ce0e8' })
  id!: string;

  @ApiProperty({ example: 'Ayush Namdev' })
  fullName!: string;

  @ApiProperty({ example: 'ayush2004namdev@gmail.com' })
  email!: string;

  @ApiProperty({ example: 'ayush.namdev@stackmentalist.com' })
  workEmail!: string;

  @ApiPropertyOptional({ example: 'https://example.com/profile.jpg' })
  profilePic?: string;

  @ApiPropertyOptional({ example: true })
  isFirstLogin?: boolean;

  @ApiProperty({ example: 'Employee', description: 'User role name' })
  role!: string;

  @ApiProperty({
    example: 'active',
    description: 'Status filter code for display',
  })
  status!: string;

  @ApiPropertyOptional({ example: '6929af08988c32221023ee05' })
  roleId?: string;

  @ApiPropertyOptional({ example: '691c414a2fb703b77713befc' })
  reportingManagerId?: string;

  @ApiPropertyOptional({ example: '691c414a2fb703b77713befc' })
  functionalManagerId?: string;

  @ApiPropertyOptional({
    example: 'John Manager',
    description: 'Full name of the reporting manager',
  })
  reportingManagerName?: string;

  @ApiPropertyOptional({
    example: 'Jane Lead',
    description: 'Full name of the functional manager',
  })
  functionalManagerName?: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439099',
    description: 'Organization ID (null for SuperAdmin)',
  })
  organizationId?: string | null;

  @ApiPropertyOptional({
    description: "Active week-off configuration for the user's organization",
  })
  weekOffConfig?: WeekOffConfig | null;

  @ApiPropertyOptional({
    description:
      "Office location geofence config from the user's organization. " +
      'When enforceOfficeCheckin is true, the client should restrict check-in to the specified radius.',
    example: {
      enforceOfficeCheckin: true,
      latitude: 18.5824222,
      longitude: 73.7260936,
      allowedRadiusMeters: 100,
    },
  })
  locationConfig?: {
    enforceOfficeCheckin: boolean;
    latitude?: number | null;
    longitude?: number | null;
    allowedRadiusMeters?: number;
  } | null;
}
