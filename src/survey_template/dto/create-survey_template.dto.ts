import { IsMongoId, IsNotEmpty, IsObject, IsString } from "class-validator";

export class CreateSurveyTemplateDto {
  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  description: string;

  @IsString()
  type: string;

  @IsObject()
  @IsNotEmpty()
  survey_json: Record<string, any>;

  @IsNotEmpty()
  @IsMongoId()
  created_by: string;
}
