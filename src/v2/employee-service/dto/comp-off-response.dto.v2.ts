import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * List item for comp-off request (used in list API response).
 */
export class CompOffListItemDtoV2 {
  @ApiProperty({ description: 'Comp-off request ID' })
  id!: string;

  @ApiProperty({ description: 'User ID' })
  userId!: string;

  @ApiProperty({ description: 'User full name (from profile)' })
  fullName!: string;

  @ApiProperty({ description: 'Leave date (UTC)' })
  leaveDate!: Date;

  @ApiPropertyOptional()
  isFirstHalf?: boolean;

  @ApiPropertyOptional()
  isSecondHalf?: boolean;

  @ApiProperty({ description: 'Comment' })
  comment!: string;

  @ApiProperty({
    description: 'Status',
    enum: ['pending', 'approved', 'rejected', 'cancelled'],
  })
  status!: string;

  @ApiPropertyOptional({ description: 'Human-readable status label' })
  statusLabel?: string;

  @ApiPropertyOptional({ description: 'Actor (approver/rejector) ID' })
  actorId?: string;

  @ApiPropertyOptional()
  approvedDate?: Date;

  @ApiPropertyOptional()
  rejectionReason?: string;

  @ApiPropertyOptional()
  cancelledDate?: Date;

  @ApiProperty({ description: 'Date when the request was created' })
  createdAt!: Date;

  @ApiPropertyOptional({
    description: 'Date when the request was last updated',
  })
  updatedAt?: Date;
}

/**
 * Paginated list response for comp-off requests.
 */
export class CompOffListResponseDtoV2 {
  @ApiProperty({
    type: [CompOffListItemDtoV2],
    description: 'List of comp-off requests',
  })
  data!: CompOffListItemDtoV2[];

  @ApiProperty({ description: 'Total count' })
  total!: number;

  @ApiProperty({ description: 'Current page' })
  page!: number;

  @ApiProperty({ description: 'Items per page' })
  limit!: number;

  @ApiProperty({ description: 'Total pages' })
  totalPages!: number;
}
