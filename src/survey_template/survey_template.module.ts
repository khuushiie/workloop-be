import { Module } from "@nestjs/common";
import { SurveyTemplateService } from "./survey_template.service";
import { SurveyTemplateController } from "./survey_template.controller";
import { MongooseModule } from "@nestjs/mongoose";
import {
  SurveyTemplate,
  SurveyTemplateSchema,
} from "./entities/survey_template.entity";
import { RbacModule } from "../rbac/rbac.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SurveyTemplate.name, schema: SurveyTemplateSchema },
    ]),
    RbacModule,
  ],
  controllers: [SurveyTemplateController],
  providers: [SurveyTemplateService],
})
export class SurveyTemplateModule {}
