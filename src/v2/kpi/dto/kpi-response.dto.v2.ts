import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class KpiResponseDtoV2 {
  @ApiProperty({
    description: 'KPI ID',
    example: '507f1f77bcf86cd799439011',
  })
  id!: string;

  @ApiProperty({
    description: 'Organization ID this KPI belongs to',
    example: '507f1f77bcf86cd799439012',
  })
  organizationId!: string;

  @ApiProperty({
    description: 'Unique KPI code',
    example: 'KPI001',
  })
  code!: string;

  @ApiProperty({
    description: 'KPI name',
    example: 'Complete Code Reviews',
  })
  name!: string;

  @ApiPropertyOptional({
    description: 'KPI description',
    example: 'Review at least 5 pull requests per week',
  })
  description?: string;

  @ApiPropertyOptional({
    description: 'KPI category',
    example: 'Development',
  })
  category?: string;

  @ApiProperty({
    description: 'Active status',
    example: true,
  })
  isActive!: boolean;

  @ApiProperty({
    description: 'Creation timestamp',
    example: '2026-02-03T10:00:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Last update timestamp',
    example: '2026-02-03T10:00:00.000Z',
  })
  updatedAt!: Date;
}
