import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class CreateMasterConfigDtoV2 {
  @ApiProperty({ example: 'Department' })
  @IsString()
  categoryName!: string;

  @ApiProperty({ example: 'Engineering' })
  @IsString()
  displayName!: string;

  @ApiProperty({ example: 'engineering' })
  @IsString()
  filterCode!: string;

  @ApiProperty({ example: 'department' })
  @IsString()
  categoryCode!: string;

  @ApiPropertyOptional({ default: true })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
