import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Request,
  UseGuards,
} from "@nestjs/common";
import { SurveyTemplateService } from "./survey_template.service";
import { CreateSurveyTemplateDto } from "./dto/create-survey_template.dto";
import { UpdateSurveyTemplateDto } from "./dto/update-survey_template.dto";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { PermissionGuard } from "../rbac/guards/permission.guard";
import { RequirePermission } from "../rbac/decorators/require-permission.decorator";
import { PermissionService } from "../rbac/services/permission.service";

@Controller("survey-template")
@UseGuards(JwtAuthGuard, PermissionGuard)
@RequirePermission("SURVEY_TEMPLATE_VIEW")
export class SurveyTemplateController {
  constructor(
    private readonly surveyTemplateService: SurveyTemplateService,
    private readonly permissionService: PermissionService,
  ) {}

  private async assertManage(user: any): Promise<void> {
    const canManage = await this.permissionService.userHasPermissions(user, [
      "SURVEY_TEMPLATE_MANAGE",
    ]);
    if (!canManage) {
      throw new ForbiddenException(
        "You are not allowed to manage survey templates.",
      );
    }
  }

  @Post()
  async create(
    @Body() createSurveyTemplateDto: CreateSurveyTemplateDto,
    @Request() req: any,
  ) {
    await this.assertManage(req.user);
    return this.surveyTemplateService.create(createSurveyTemplateDto);
  }

  @Get()
  async findAll(@Request() req: any) {
    await this.assertManage(req.user);
    return this.surveyTemplateService.findAll();
  }

  @Get(":id")
  async findOne(@Param("id") id: string, @Request() req: any) {
    await this.assertManage(req.user);
    return this.surveyTemplateService.findOne(id);
  }

  @Patch(":id")
  async update(
    @Param("id") id: string,
    @Body() updateSurveyTemplateDto: UpdateSurveyTemplateDto,
    @Request() req: any,
  ) {
    await this.assertManage(req.user);
    return this.surveyTemplateService.update(id, updateSurveyTemplateDto);
  }

  @Delete(":id")
  async remove(@Param("id") id: string, @Request() req: any) {
    await this.assertManage(req.user);
    return this.surveyTemplateService.remove(id);
  }
}
