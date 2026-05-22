import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from "@nestjs/common";
import { SurveyService } from "./survey.service";
import { CreateSurveyDto } from "./dto/create-survey.dto";
import { UpdateSurveyDto } from "./dto/update-survey.dto";
import { QuerySurveyDto } from "./dto/query-survey.dto";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { PermissionGuard } from "../rbac/guards/permission.guard";
import { RequirePermission } from "../rbac/decorators/require-permission.decorator";
import { PermissionService } from "../rbac/services/permission.service";

@Controller("survey")
@UseGuards(JwtAuthGuard, PermissionGuard)
@RequirePermission(["SURVEY_CAMPAIGNS_VIEW", "MY_SURVEYS_VIEW"])
export class SurveyController {
  constructor(
    private readonly surveyService: SurveyService,
    private readonly permissionService: PermissionService,
  ) {}

  private async canManageCampaigns(user: any): Promise<boolean> {
    return this.permissionService.userHasPermissions(user, [
      "SURVEY_CAMPAIGNS_MANAGE",
    ]);
  }

  private async assertManage(user: any): Promise<void> {
    if (!(await this.canManageCampaigns(user))) {
      throw new ForbiddenException("You are not allowed to modify surveys.");
    }
  }

  @Post()
  async create(@Body() createSurveyDto: CreateSurveyDto, @Request() req: any) {
    await this.assertManage(req.user);
    return this.surveyService.create(createSurveyDto);
  }

  @Get("management")
  async findAllWithPagination(
    @Query() queryDto: QuerySurveyDto,
    @Request() req: any
  ) {
    await this.assertManage(req.user);
    return this.surveyService.findAllWithPagination(queryDto);
  }

  @Get("my/:userId")
  async findMySurvey(@Param("userId") userId: string) {
    return this.surveyService.findMySurvey(userId);
  }

  @Get("stats")
  async getStats(@Request() req: any) {
    await this.assertManage(req.user);
    return this.surveyService.getStats();
  }

  @Patch(":id/toggle-active")
  async toggleActive(@Param("id") id: string, @Request() req: any) {
    await this.assertManage(req.user);
    return this.surveyService.toggleActive(id);
  }

  @Get("byStatus/:status")
  async findAll(@Param("status") status?: string, @Request() req?: any) {
    if (status === "draft" || status === "archived") {
      await this.assertManage(req?.user);
    }
    let surveys;
    if (status == "draft" || status == "published") {
      surveys = await this.surveyService.findByStatus(status);
    } else {
      surveys = await this.surveyService.findAll();
    }
    return {
      success: true,
      message: "Surveys fetched successfully",
      data: surveys,
    };
  }

  @Get("byId/:id")
  findOne(@Param("id") id: string) {
    return this.surveyService.findOne(id);
  }

  @Patch(":id")
  async update(
    @Param("id") id: string,
    @Body() updateSurveyDto: UpdateSurveyDto,
    @Request() req: any,
  ) {
    await this.assertManage(req.user);
    return this.surveyService.update(id, updateSurveyDto);
  }

  @Delete(":id")
  async remove(@Param("id") id: string, @Request() req: any) {
    await this.assertManage(req.user);
    return this.surveyService.remove(id);
  }
}
