import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class BillingBreakdownItemDtoV2 {
  @ApiProperty() periodStart!: string;
  @ApiProperty() periodEnd!: string;
  @ApiProperty() planType!: string;
  @ApiProperty() daysActive!: number;
  @ApiProperty() totalDaysInMonth!: number;
  @ApiProperty() userLimit!: number;
  @ApiProperty() costPerDeveloper!: number;
  @ApiProperty() amount!: number;
}

export class BillingCurrentResponseDtoV2 {
  @ApiProperty({
    description: 'Billing month as UTC ISO date (start of month)',
    example: '2025-03-01T00:00:00.000Z',
  })
  billingMonth!: string;

  @ApiProperty({ description: 'Total amount for the month', example: 23709.67 })
  totalAmount!: number;

  @ApiProperty({
    description: 'Status: pending (preview) or from stored record',
    example: 'pending',
    enum: ['pending', 'paid', 'overdue'],
  })
  status!: string;

  @ApiPropertyOptional({ description: 'When marked paid' })
  paidAt?: string | null;

  @ApiProperty({
    description: 'Pro-rated breakdown by period',
    type: [BillingBreakdownItemDtoV2],
  })
  breakdown!: BillingBreakdownItemDtoV2[];

  @ApiProperty({
    description: 'Whether this is a preview (current month) or stored record',
  })
  isPreview!: boolean;
}

/**
 * Response for GET /billing/current only — no breakdown; includes org’s current plan rate and license limit.
 */
export class BillingCurrentMonthResponseDtoV2 {
  @ApiProperty({
    description: 'Billing month as UTC ISO date (start of month)',
    example: '2025-03-01T00:00:00.000Z',
  })
  billingMonth!: string;

  @ApiProperty({ description: 'Total amount for the month', example: 23709.67 })
  totalAmount!: number;

  @ApiProperty({
    description: 'Status: pending (preview) or from stored record',
    example: 'pending',
    enum: ['pending', 'paid', 'overdue'],
  })
  status!: string;

  @ApiPropertyOptional({ description: 'When marked paid' })
  paidAt?: string | null;

  @ApiProperty({
    description: 'Whether this is a preview (current month) or stored record',
  })
  isPreview!: boolean;

  @ApiProperty({
    description: 'Current subscription cost per developer per month (from organization plan)',
    example: 999,
  })
  costPerDeveloper!: number;

  @ApiProperty({
    description: 'Current organization purchased license limit (userLimit / total seats)',
    example: 50,
  })
  userLimit!: number;
}
