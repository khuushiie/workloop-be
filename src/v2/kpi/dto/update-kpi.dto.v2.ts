import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { CreateKpiDtoV2 } from './create-kpi.dto.v2';

export class UpdateKpiDtoV2 extends PartialType(CreateKpiDtoV2) {
  @ApiPropertyOptional({
    description: 'Unique KPI code',
    example: 'KPI001',
  })
  code?: string;

  @ApiPropertyOptional({
    description: 'KPI name',
    example: 'Complete Code Reviews',
  })
  name?: string;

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

  @ApiPropertyOptional({
    description: 'Active status',
    example: true,
  })
  isActive?: boolean;
}
