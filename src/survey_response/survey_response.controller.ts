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
import { Types } from "mongoose";
import { SurveyResponseService } from "./survey_response.service";
import { CreateSurveyResponseDto } from "./dto/create-survey_response.dto";
import { UpdateSurveyResponseDto } from "./dto/update-survey_response.dto";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { PermissionGuard } from "../rbac/guards/permission.guard";
import { RequirePermission } from "../rbac/decorators/require-permission.decorator";
import { PermissionService } from "../rbac/services/permission.service";

@UseGuards(JwtAuthGuard, PermissionGuard)
@RequirePermission(["SURVEY_RESPONSE_VIEW", "MY_SURVEYS_VIEW"])
@Controller("survey-response")
export class SurveyResponseController {
  constructor(
    private readonly surveyResponseService: SurveyResponseService,
    private readonly permissionService: PermissionService,
  ) {}

  private async canManageResponses(user: any): Promise<boolean> {
    return this.permissionService.userHasPermissions(user, [
      "SURVEY_RESPONSE_MANAGE",
    ]);
  }

  private async hasSelfAccess(user: any): Promise<boolean> {
    return this.permissionService.userHasPermissions(user, ["MY_SURVEYS_VIEW"]);
  }

  private async assertManage(user: any): Promise<void> {
    if (!(await this.canManageResponses(user))) {
      throw new ForbiddenException(
        "You are not allowed to manage survey responses.",
      );
    }
  }

  private async assertSelfOrManage(
    user: any,
    targetUserId?: string | Types.ObjectId,
  ): Promise<void> {
    if (await this.canManageResponses(user)) return;
    if (!(await this.hasSelfAccess(user))) {
      throw new ForbiddenException(
        "You are not allowed to access this response.",
      );
    }
    const requesterId = user?.sub || user?.id || user?._id;
    const normalizedTargetId = targetUserId?.toString();
    if (
      !requesterId ||
      !normalizedTargetId ||
      requesterId !== normalizedTargetId
    ) {
      throw new ForbiddenException(
        "You are not allowed to access this response.",
      );
    }
  }

  @Post()
  async create(
    @Body() createSurveyResponseDto: CreateSurveyResponseDto,
    @Request() req: any,
  ) {
    const targetUserId =
      (createSurveyResponseDto.user as any)?.toString?.() ??
      createSurveyResponseDto.user;
    await this.assertSelfOrManage(req.user, targetUserId);

    const canManage = await this.canManageResponses(req.user);
    const payload = canManage
      ? createSurveyResponseDto
      : ({
          ...createSurveyResponseDto,
          user: new Types.ObjectId(req.user.sub),
        } as unknown as CreateSurveyResponseDto);

    return this.surveyResponseService.create(payload);
  }

  @Get()
  async findAll(@Request() req: any) {
    await this.assertManage(req.user);
    return this.surveyResponseService.findAll();
  }

  @Get("/:surveyId/user/:userId")
  async getUserSurveyResponse(
    @Param("surveyId") surveyId: string,
    @Param("userId") empId: string,
    @Request() req: any,
  ) {
    await this.assertSelfOrManage(req.user, empId);
    return this.surveyResponseService.getUserSurveyResponse(surveyId, empId);
  }

  @Get("user/:userId")
  async getResponsesByUser(
    @Param("userId") userId: string,
    @Request() req: any,
  ) {
    await this.assertSelfOrManage(req.user, userId);
    return this.surveyResponseService.findResponsesByUserId(userId);
  }

  @Get("response")
  async getSurveyResponsesFromSurveyOrUser(
    @Query("userId") userId?: string,
    @Query("surveyId") surveyId?: string,
    @Request() req?: any,
  ) {
    if (userId) {
      await this.assertSelfOrManage(req.user, userId);
    } else {
      await this.assertManage(req.user);
    }
    try {
      return await this.surveyResponseService.getSurveyResponsesFromSurveyOrUser(
        userId,
        surveyId,
      );
    } catch (error) {
      return {
        success: false,
        message: error.message || "Failed to fetch survey responses",
        data: [],
      };
    }
  }

  @Get(":surveyId")
  async findOne(@Param("surveyId") id: string, @Request() req: any) {
    await this.assertManage(req.user);
    return this.surveyResponseService.findResponsesBySurveyId(id);
  }
}
