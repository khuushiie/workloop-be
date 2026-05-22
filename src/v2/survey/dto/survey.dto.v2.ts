import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

class QuestionOptionDto {
  @IsString()
  @ApiProperty({
    example: 'Excellent',
    description: 'The display text for the option',
  })
  label!: string;

  @IsString()
  @ApiProperty({
    example: '5',
    description: 'The underlying value stored in the database',
  })
  value!: string;
}

class SurveyQuestionDto {
  @IsNotEmpty()
  @IsString()
  questionText!: string;

  @IsNotEmpty()
  @IsEnum(['short_text', 'long_text', 'number', 'mcq', 'rating', 'date', 'checkbox'])
  type!: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuestionOptionDto)
  options?: QuestionOptionDto[];

  @IsNotEmpty()
  @IsBoolean()
  isRequired!: boolean;

  @IsNotEmpty()
  @IsNumber()
  orderIndex!: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(10)
  maxRating?: number;
}

class AssigneeDto {
  @IsNotEmpty()
  @IsEnum(['individual', 'department', 'role', 'designation'])
  type!: 'individual' | 'department' | 'role' | 'designation';

  @IsNotEmpty()
  @IsArray()
  value!: string[];
}

export class UpsertSurveyDto {
  @IsOptional()
  @IsMongoId()
  id?: string;

  @IsNotEmpty()
  @IsString()
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SurveyQuestionDto)
  questions!: SurveyQuestionDto[];

  @IsNotEmpty()
  @ValidateNested()
  @Type(() => AssigneeDto)
  assignee!: AssigneeDto;

  @IsNotEmpty()
  @IsDateString()
  startTime!: string;

  @IsNotEmpty()
  @IsDateString()
  endTime!: string;

  @IsNotEmpty()
  @IsEnum(['draft', 'published', 'template', 'inactive'])
  status!: string;
}

export class DuplicateSurveyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;
}

export class SurveyQuestionResponseDto {
  @ApiProperty({
    example: '65c4a123f1234567890abcde',
    description: 'Unique question ID',
  })
  _id!: string;

  @ApiProperty({
    example: 'How would you rate the onboarding process?',
    description: 'The actual question text',
  })
  questionText!: string;

  @ApiProperty({
    example: 'rating',
    enum: ['short_text', 'long_text', 'number', 'mcq', 'rating', 'date', 'checkbox'],
    description: 'Determines the UI component to render',
  })
  type!: 'short_text' | 'long_text' | 'number' | 'mcq' | 'rating' | 'date' | 'checkbox';

  @ApiProperty({
    type: [QuestionOptionDto],
    required: false,
    description: 'Options for MCQ or Selection based questions',
  })
  options?: QuestionOptionDto[];

  @ApiProperty({ example: true, description: 'Mandatory field flag' })
  isRequired!: boolean;

  @ApiProperty({ example: 1, description: 'Display order of the question' })
  orderIndex!: number;

  @ApiProperty({
    example: 5,
    required: false,
    description: 'Maximum scale for rating type questions (e.g., 5 or 10)',
  })
  maxRating?: number;

  @ApiProperty({
    example: '2026-02-09T10:00:00.000Z',
    required: false,
    description: 'Optional placeholder or default value',
  })
  defaultValue?: string;
}

export class SurveyResponseDto {
  @ApiProperty({ example: '6989a27c4e804b3964922dfc' })
  _id!: string;

  @ApiProperty({ example: 'Annual Engagement Survey' })
  title!: string;

  @ApiProperty({ example: 'Feedback for Q1 2026', required: false })
  description?: string;

  @ApiProperty({
    example: 'published',
    enum: ['draft', 'published', 'template', 'inactive'],
  })
  status!: string;

  @ApiProperty({ type: [SurveyQuestionResponseDto] })
  questions!: SurveyQuestionResponseDto[];

  @ApiProperty({ example: '2026-02-10T09:00:00.000Z' })
  startTime!: Date;

  @ApiProperty({ example: '2026-02-20T18:00:00.000Z' })
  endTime!: Date;

  @ApiProperty({
    example: 'Shiv Vardhan Singh Sikarwar',
    description: 'Full name from joined profile',
  })
  createdBy!: string;

  @ApiProperty({ example: '2026-02-09T08:54:17.349Z' })
  createdAt!: Date;
}

export class SurveyRequestListResponseDtoV2 {
  @ApiProperty({ type: [SurveyResponseDto] })
  data!: SurveyResponseDto[];

  @ApiProperty({ example: 100 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;
}
