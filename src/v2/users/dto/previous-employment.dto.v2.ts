import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDate, IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';
import { ToOptionalDate } from '../../common/decorators/to-date.decorator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

export class CreatePreviousEmploymentDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  @IsObjectId()
  userId!: string;

  @ApiProperty({ example: 'Google' })
  @IsString()
  @IsNotEmpty()
  employerName!: string;

  @ApiPropertyOptional({ example: 'Software Engineer' })
  @IsOptional()
  @IsString()
  designation?: string;

  @ApiPropertyOptional({ example: '2020-07-01' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  startDate?: string;

  @ApiPropertyOptional({ example: '2023-12-31' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  endDate?: string;

  @ApiPropertyOptional({ example: 2500000 })
  @IsOptional()
  @IsNumber()
  annualCTC?: number;

  @ApiPropertyOptional({ example: 'Better opportunity' })
  @IsOptional()
  @IsString()
  reasonForLeaving?: string;
}

export class UpdatePreviousEmploymentDtoV2 {
  @ApiPropertyOptional({ example: 'Google' })
  @IsOptional()
  @IsString()
  employerName?: string;

  @ApiPropertyOptional({ example: 'Software Engineer' })
  @IsOptional()
  @IsString()
  designation?: string;

  @ApiPropertyOptional({ example: '2020-07-01' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  startDate?: string;

  @ApiPropertyOptional({ example: '2023-12-31' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  endDate?: string;

  @ApiPropertyOptional({ example: 2500000 })
  @IsOptional()
  @IsNumber()
  annualCTC?: number;

  @ApiPropertyOptional({ example: 'Better opportunity' })
  @IsOptional()
  @IsString()
  reasonForLeaving?: string;
}

export class PreviousEmploymentResponseDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439090' })
  id!: string;

  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  userId!: string;

  @ApiProperty({ example: 'Google' })
  employerName!: string;

  @ApiPropertyOptional({ example: 'Software Engineer' })
  designation?: string;

  @ApiPropertyOptional({ example: '2020-07-01T00:00:00.000Z' })
  startDate?: string;

  @ApiPropertyOptional({ example: '2023-12-31T00:00:00.000Z' })
  endDate?: string;

  @ApiPropertyOptional({ example: 2500000 })
  annualCTC?: number;

  @ApiPropertyOptional({ example: 'Better opportunity' })
  reasonForLeaving?: string;
}
