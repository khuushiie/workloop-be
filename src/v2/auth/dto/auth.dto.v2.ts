import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { UserResponseDtoV2 } from '../../users';

/**
 * V2 Auth DTOs
 * DTOs for authentication operations only
 * User-related DTOs are in users/dto/
 */

// ============================================
// REQUEST DTOs
// ============================================

export class LoginDtoV2 {
  @ApiProperty({
    description: 'Work email address',
    example: 'john.doe@company.com',
  })
  @IsString()
  @MaxLength(100)
  workEmail!: string;

  @ApiProperty({
    description: 'User password',
    example: 'SecureP@ssw0rd',
  })
  @IsString()
  password!: string;

  @ApiPropertyOptional({
    description:
      'Organization code (3–4 char). Required for non-SuperAdmin users; optional for SuperAdmin. Used for lookup from URL subdomain.',
    example: 'ACME',
  })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  orgCode?: string;
}

export class ChangePasswordDtoV2 {
  @ApiProperty({
    description: 'Current password',
    example: 'OldP@ssw0rd',
  })
  @IsString()
  currentPassword!: string;

  @ApiProperty({
    description: 'New password (minimum 8 characters)',
    example: 'NewSecureP@ssw0rd',
    minLength: 8,
  })
  @IsString()
  @MinLength(8)
  newPassword!: string;
}

export class ResetPasswordDtoV2 {
  @ApiProperty({
    description: 'New password (minimum 8 characters)',
    example: 'NewSecureP@ssw0rd',
    minLength: 8,
  })
  @IsString()
  @MinLength(8)
  newPassword!: string;
}

export class ResetNewPasswordDtoV2 {
  @ApiProperty({
    description: 'New password (minimum 8 characters)',
    example: 'NewSecureP@ssw0rd',
    minLength: 8,
  })
  @IsString()
  @MinLength(8)
  newPassword!: string;

  @ApiProperty({
    description: 'OTP',
    example: '123456',
    minLength: 6,
  })
  @IsString()
  @MinLength(6)
  otp!: string;

  @ApiProperty({
    description: 'Work email address',
    example: 'john.doe@company.com',
  })
  @IsString()
  @MaxLength(100)
  workEmail!: string;
}

// ============================================
// RESPONSE DTOs
// ============================================

export class WeekOffRuleResponseDto {
  @ApiProperty({ example: 6 })
  weekday!: number;

  @ApiProperty({ example: 'NTH' })
  pattern!: string;

  @ApiPropertyOptional({ example: [2] })
  occurrences?: number[];
}

export class WeekOffConfigResponseDto {
  @ApiProperty({ type: [WeekOffRuleResponseDto] })
  rules!: WeekOffRuleResponseDto[];

  @ApiPropertyOptional({ example: 'Week off' })
  label?: string;
}

export class OrganizationSettingsResponseDto {
  @ApiPropertyOptional({ type: WeekOffConfigResponseDto })
  weekOffConfig?: WeekOffConfigResponseDto | null;
}

export class LoginResponseDtoV2 {
  @ApiProperty({
    description: 'JWT access token',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  })
  access_token!: string;

  @ApiProperty({
    description: 'User information',
    type: UserResponseDtoV2,
  })
  user!: UserResponseDtoV2;

  @ApiPropertyOptional({
    description: 'Organization-level settings (only for non-SuperAdmin users)',
    type: OrganizationSettingsResponseDto,
  })
  organizationSettings?: OrganizationSettingsResponseDto;
}

export class MessageResponseDtoV2 {
  @ApiProperty({
    description: 'Response message',
    example: 'Operation completed successfully',
  })
  message!: string;
}

// ============================================
// ERROR DTOs (for Swagger documentation)
// ============================================

export class UnauthorizedResponseDtoV2 {
  @ApiProperty({ example: 401 })
  statusCode!: number;

  @ApiProperty({ example: 'Unauthorized' })
  message!: string;
}

export class BadRequestResponseDtoV2 {
  @ApiProperty({ example: 400 })
  statusCode!: number;

  @ApiProperty({
    example: ['password must be longer than or equal to 8 characters'],
  })
  message!: string[];

  @ApiProperty({ example: 'Bad Request' })
  error!: string;
}

export class ConflictResponseDtoV2 {
  @ApiProperty({ example: 409 })
  statusCode!: number;

  @ApiProperty({ example: 'User with this email already exists' })
  message!: string;
}
