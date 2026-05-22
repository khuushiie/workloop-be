import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Response DTO for regularization request
 */
export class RegularizationResponseDtoV2 {
  @ApiProperty({ description: 'Regularization request ID' })
  id!: string;

  @ApiProperty({ description: 'User ID' })
  userId!: string;

  @ApiPropertyOptional({
    description: 'Employee full name (firstName + lastName)',
  })
  fullName?: string;

  @ApiPropertyOptional({ description: 'Employee work email' })
  workEmail?: string;

  @ApiPropertyOptional({ description: 'Employee ID' })
  employeeId?: string;

  @ApiPropertyOptional({ description: 'Department ID (from master config)' })
  departmentId?: string;

  @ApiPropertyOptional({ description: 'Department name' })
  departmentName?: string;

  @ApiPropertyOptional({
    description: 'Reporting manager user ID (of the regularization applicant)',
  })
  reportingManagerId?: string;

  @ApiPropertyOptional({ description: 'Reporting manager full name' })
  reportingManagerName?: string;

  @ApiPropertyOptional({
    description: 'Functional manager user ID (of the regularization applicant)',
  })
  functionalManagerId?: string;

  @ApiPropertyOptional({ description: 'Functional manager full name' })
  functionalManagerName?: string;

  @ApiProperty({ description: 'Date of attendance (UTC)' })
  date!: Date;

  @ApiProperty({ description: 'Regularization type ID' })
  regularizationType!: string;

  @ApiPropertyOptional({
    description: 'Regularization type name from master config',
  })
  regularizationTypeName?: string;

  @ApiPropertyOptional({ description: 'Requested check-in time (UTC)' })
  requestedCheckInTime?: Date;

  @ApiPropertyOptional({ description: 'Requested check-out time (UTC)' })
  requestedCheckOutTime?: Date;

  @ApiPropertyOptional({
    description: 'Actual check-in time from attendance (UTC)',
  })
  actualCheckInTime?: Date;

  @ApiPropertyOptional({
    description: 'Actual check-out time from attendance (UTC)',
  })
  actualCheckOutTime?: Date;

  @ApiPropertyOptional({
    description: 'Additional notes/remarks for regularization',
  })
  reason?: string;

  @ApiProperty({
    description: 'Current status',
  })
  status!: string;

  @ApiPropertyOptional({ description: 'Human-readable status label' })
  statusLabel?: string;

  @ApiPropertyOptional({
    description: 'IDs of current approvers',
    type: [String],
  })
  currentActorIds?: string[];

  @ApiPropertyOptional({
    description: 'Current approver name (first in group)',
  })
  currentActorName?: string;

  @ApiPropertyOptional({ description: 'Approved by user ID' })
  approvedBy?: string;

  @ApiPropertyOptional({ description: 'Approved by user name' })
  approvedByName?: string;

  @ApiPropertyOptional({ description: 'Approval date' })
  approvedDate?: Date;

  @ApiPropertyOptional({ description: 'Rejection reason' })
  rejectionReason?: string;

  @ApiProperty({ description: 'Whether attendance has been updated' })
  attendanceUpdated!: boolean;

  @ApiPropertyOptional({
    description: 'Date when the regularization was applied/submitted',
  })
  appliedDate?: Date;

  @ApiProperty({ description: 'Created at' })
  createdAt!: Date;

  @ApiProperty({ description: 'Updated at' })
  updatedAt!: Date;
}

/**
 * Response DTO for paginated regularization requests
 */
export class RegularizationListResponseDtoV2 {
  @ApiProperty({
    description: 'List of regularization requests',
    type: [RegularizationResponseDtoV2],
  })
  data!: RegularizationResponseDtoV2[];

  @ApiProperty({ description: 'Total count' })
  total!: number;

  @ApiProperty({ description: 'Current page' })
  page!: number;

  @ApiProperty({ description: 'Items per page' })
  limit!: number;

  @ApiProperty({ description: 'Total pages' })
  totalPages!: number;
}
