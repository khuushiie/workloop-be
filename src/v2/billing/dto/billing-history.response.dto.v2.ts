import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class BillingHistoryItemDtoV2 {
  @ApiProperty() id!: string;
  @ApiProperty() billingMonth!: string;
  @ApiProperty() totalAmount!: number;
  @ApiProperty({ enum: ['pending', 'paid', 'overdue'] }) status!: string;
  @ApiPropertyOptional() paidAt?: string | null;
}

/**
 * Paginated billing history (same shape as timesheet / leave list APIs)
 */
export class BillingHistoryResponseDtoV2 {
  @ApiProperty({
    description: 'List of billing records',
    type: [BillingHistoryItemDtoV2],
  })
  data!: BillingHistoryItemDtoV2[];

  @ApiProperty({ description: 'Total count' })
  total!: number;

  @ApiProperty({ description: 'Current page' })
  page!: number;

  @ApiProperty({ description: 'Items per page' })
  limit!: number;

  @ApiProperty({ description: 'Total pages' })
  totalPages!: number;
}
