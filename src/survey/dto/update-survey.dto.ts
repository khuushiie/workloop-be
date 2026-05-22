import { PartialType } from '@nestjs/swagger';
import { CreateSurveyDto } from './create-survey.dto';
import { IsString, IsNotEmpty, IsObject, IsBoolean, IsDate, IsArray } from 'class-validator';
import { Type } from 'class-transformer';
import { Types } from 'mongoose';

export class UpdateSurveyDto extends PartialType(CreateSurveyDto) {
  @IsString()
  @IsNotEmpty()
  title: string;

    @IsArray()
    @IsNotEmpty({ each: true })
    @Type(() => Types.ObjectId)
    userIds: Types.ObjectId[]; 

    @IsString()
    @IsNotEmpty()
    description: string

  @IsObject()
  @IsNotEmpty()
  surveyJson: Record<string, any>;

  @IsDate()
  @Type(() => Date)
  startDate: Date;

  @IsDate()
  @Type(() => Date)
  endDate: Date;

  @IsString()
  status: string = "draft";

  @IsBoolean()
  anonymity: boolean;

  @IsBoolean()
  isActive?: boolean;
}
