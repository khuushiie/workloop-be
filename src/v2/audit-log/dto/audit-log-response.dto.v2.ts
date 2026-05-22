import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AuditEntity } from '../enums/audit-entity.enum';

export class AuditLogUserDto {
  @ApiProperty({ example: '665a1f2e4b3c2d001a8e4f01', description: 'User ID' })
  id!: string;

  @ApiProperty({ example: 'Admin User', description: 'Full name of the user' })
  fullName!: string;

  @ApiPropertyOptional({
    example: 'USR-001',
    description: 'Employee ID (may be null for system users)',
    nullable: true,
  })
  employeeId?: string | null;
}

export class AuditLogItemDtoV2 {
  @ApiProperty({
    example: '665b2a3f5c4d3e002b9f5a02',
    description: 'Audit log entry ID',
  })
  id!: string;

  @ApiProperty({
    type: AuditLogUserDto,
    description: 'User who performed the action',
  })
  user!: AuditLogUserDto;

  @ApiProperty({
    example: 'Added Licenses',
    description: 'Human-readable action label',
  })
  action!: string;

  @ApiProperty({
    example: 'License',
    enum: AuditEntity,
    description: 'Entity category (License, Employee, Billing)',
  })
  category!: string;

  @ApiProperty({
    example: 'Added 10 new licenses. Total licenses increased from 100 to 110',
    description: 'Detailed summary of what happened',
  })
  details!: string;

  @ApiProperty({
    example: '2026-03-19T14:32:15.000Z',
    description: 'ISO 8601 timestamp of the event',
  })
  timestamp!: string;
}

/**
 * Paginated list response (same shape as timesheet / leave list APIs)
 */
export class AuditLogListResponseDtoV2 {
  @ApiProperty({
    description: 'List of audit log entries',
    type: [AuditLogItemDtoV2],
  })
  data!: AuditLogItemDtoV2[];

  @ApiProperty({ description: 'Total count' })
  total!: number;

  @ApiProperty({ description: 'Current page' })
  page!: number;

  @ApiProperty({ description: 'Items per page' })
  limit!: number;

  @ApiProperty({ description: 'Total pages' })
  totalPages!: number;
}
