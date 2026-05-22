import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty } from 'class-validator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

export class KpiCompletionItemDtoV2 {
  @ApiProperty({
    description: 'KPI ObjectId',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  kpiId!: string;

  @ApiProperty({
    description: 'Whether this KPI is completed',
    example: true,
  })
  @IsNotEmpty()
  @IsBoolean()
  isCompleted!: boolean;
}
