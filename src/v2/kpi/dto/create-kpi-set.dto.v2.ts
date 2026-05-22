import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { TimelineType } from '../schemas';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

export class CreateKpiSetDtoV2 {
  @ApiProperty({
    description: 'Unique KPI Set code',
    example: 'SET-W-001',
    maxLength: 50,
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(50)
  code!: string;

  @ApiProperty({
    description: 'KPI Set name',
    example: 'Developer Weekly Goals',
    maxLength: 200,
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional({
    description: 'KPI Set description',
    example: 'Weekly performance goals for developers',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiProperty({
    description: 'Timeline/period type',
    example: TimelineType.WEEKLY,
    enum: TimelineType,
  })
  @IsNotEmpty()
  @IsEnum(TimelineType)
  timeline!: TimelineType;

  @ApiProperty({
    description: 'Array of KPI ObjectIds (1-20 KPIs)',
    example: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'],
    type: [String],
    minItems: 1,
    maxItems: 20,
  })
  @IsNotEmpty()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsObjectId({ each: true })
  kpiIds!: string[];

  @ApiPropertyOptional({
    description: 'Points awarded for completing this set',
    example: 10,
    default: 1,
    minimum: 1,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  points?: number;

  @ApiPropertyOptional({
    description: 'Minimum number of KPIs to complete (optional)',
    example: 4,
    minimum: 1,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  minKpisToComplete?: number;

  @ApiPropertyOptional({
    description: 'Active status',
    example: true,
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
