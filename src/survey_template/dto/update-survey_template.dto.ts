import { PartialType } from "@nestjs/swagger";
import { CreateSurveyTemplateDto } from "./create-survey_template.dto";
import { IsNotEmpty, IsObject, IsString } from "class-validator";

export class UpdateSurveyTemplateDto extends PartialType(
  CreateSurveyTemplateDto,
) {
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
}
