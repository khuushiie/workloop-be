import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class SurveyAnswerDto {
  @ApiProperty({ example: '65c4a123f1234567890abcde' })
  @IsMongoId()
  @IsNotEmpty()
  questionId!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @ValidateIf((o) => typeof o.value === 'string' || Array.isArray(o.value))
  value?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber()
  numericValue?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  BooleanValue?: boolean;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  dateValue?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  selectedOptionLabel?: string;
}

export class SubmissionDto {
  @ApiProperty({ type: [SurveyAnswerDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SurveyAnswerDto)
  answers!: SurveyAnswerDto[];
}
