import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
} from "@nestjs/common";
import { SetScoresService, CreateSetScoreDto } from "./set-scores.service";
import { JwtAuthGuard } from "../../auth/guards/jwt-auth.guard";
import { PermissionGuard } from "../../rbac/guards/permission.guard";
import { RequirePermission } from "../../rbac/decorators/require-permission.decorator";

@Controller("set-scores")
@UseGuards(JwtAuthGuard, PermissionGuard)
@RequirePermission("KPI_SCORES_VIEW")
export class SetScoresController {
  constructor(private readonly setScoresService: SetScoresService) {}

  /**
   * GET /set-scores/users-for-scoring
   * Get list of users the current user can score
   * Admins see all users, Managers see only their subordinates
   */
  @Get("users-for-scoring")
  async getUsersForScoring(
    @Request() req: any,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("search") search?: string,
    @Query("onlyActive") onlyActive?: string,
    @Query("department") department?: string,
    @Query("reportingManager") reportingManager?: string,
    @Query("functionalManager") functionalManager?: string
  ) {
    const currentUserId = req.user.sub;
    const currentUserRole = req.user.role;
    const isSuperAdmin = req.user.isSuperAdmin || false;

    const result = await this.setScoresService.getUsersForScoring(
      currentUserId,
      currentUserRole,
      isSuperAdmin,
      {
        page: page ? parseInt(page) : undefined,
        limit: limit ? parseInt(limit) : undefined,
        search,
        onlyActive: onlyActive === "true",
        department,
        reportingManager,
        functionalManager,
      }
    );

    const userIds = result.data.map((user: any) => user._id || user.id);
    const statusMap =
      await this.setScoresService.getUsersScoringStatus(userIds);
    result.data = result.data.map((user: any) => ({
      ...user,
      scoringStatus: statusMap[user._id || user.id] || { status: "Not scored" },
    }));

    return result;
  }

  /**
   * POST /set-scores
   * Score a set for a user with checkbox completion status
   */
  @Post()
  async createSetScore(@Body() dto: CreateSetScoreDto, @Request() req: any) {
    if (!dto.scoredBy && req.user?.id) {
      dto.scoredBy = req.user.id;
    }
    return this.setScoresService.createOrUpdateSetScore(dto);
  }

  /**
   * POST /set-scores/bulk
   * Bulk score multiple sets for a user in a single request
   * Reduces server overhead by processing all scores together
   */
  @Post("bulk")
  async bulkCreateSetScores(
    @Body() dtos: CreateSetScoreDto[],
    @Request() req: any,
  ) {
    const scoredBy = req.user?.id;
    if (scoredBy) {
      dtos = dtos.map((dto) => ({
        ...dto,
        scoredBy: dto.scoredBy || scoredBy,
      }));
    }
    return this.setScoresService.bulkCreateOrUpdateSetScores(dtos);
  }

  /**
   * GET /set-scores/user/:userId
   * Get all set scores for a specific user
   */
  @Get("user/:userId")
  async getUserSetScores(
    @Param("userId") userId: string,
    @Query("setId") setId?: string,
    @Query("periodStart") periodStart?: string,
    @Query("periodEnd") periodEnd?: string,
    @Query("period") period?: string,
  ) {
    const filters: any = {};
    if (setId) filters.setId = setId;
    if (periodStart) filters.periodStart = new Date(periodStart);
    if (periodEnd) filters.periodEnd = new Date(periodEnd);
    if (period) filters.period = period;

    return this.setScoresService.getUserSetScores(userId, filters);
  }

  /**
   * GET /set-scores/user/:userId/history
   * Get detailed score history with checkbox status for each KPI
   * Regular users only see approved scores
   */
  @Get("user/:userId/history")
  async getUserScoreHistory(
    @Param("userId") userId: string,
    @Query("setId") setId?: string,
    @Request() req?: any,
  ) {
    const viewerRole = req?.user?.role;
    return this.setScoresService.getUserScoreHistory(userId, setId, viewerRole);
  }

  /**
   * GET /set-scores/period
   * Get scores for a specific set and period (for admins)
   */
  @Get("period")
  async getSetScoresForPeriod(
    @Query("setId") setId: string,
    @Query("periodStart") periodStart: string,
    @Query("periodEnd") periodEnd: string,
  ) {
    if (!setId || !periodStart || !periodEnd) {
      throw new Error("setId, periodStart, and periodEnd are required");
    }
    return this.setScoresService.getSetScoresForPeriod(
      setId,
      new Date(periodStart),
      new Date(periodEnd),
    );
  }

  /**
   * GET /set-scores
   * Get all set scores with optional filters (for admin/reporting)
   */
  @Get()
  async getAllSetScores(
    @Query("userId") userId?: string,
    @Query("setId") setId?: string,
    @Query("periodStart") periodStart?: string,
    @Query("periodEnd") periodEnd?: string,
    @Query("period") period?: string,
    @Query("limit") limit?: string,
    @Query("skip") skip?: string,
  ) {
    const filters: any = {};
    if (userId) filters.userId = userId;
    if (setId) filters.setId = setId;
    if (periodStart) filters.periodStart = new Date(periodStart);
    if (periodEnd) filters.periodEnd = new Date(periodEnd);
    if (period) filters.period = period;
    if (limit) filters.limit = parseInt(limit);
    if (skip) filters.skip = parseInt(skip);

    return this.setScoresService.getAllSetScores(filters);
  }

  /**
   * DELETE /set-scores/:id
   * Delete a set score
   */
  @Delete(":id")
  async deleteSetScore(@Param("id") id: string) {
    await this.setScoresService.deleteSetScore(id);
    return { message: "Set score deleted successfully" };
  }

  /**
   * POST /set-scores/:id/approve
   * Approve a set score (for Functional Manager or Admin)
   */
  @Post(":id/approve")
  async approveSetScore(
    @Param("id") id: string,
    @Body()
    body: {
      approverComment?: string;
      updatedScores?: Record<
        string,
        { isCompleted: boolean; comment?: string }
      >;
    },
    @Request() req: any,
  ) {
    const approverId = req.user?.id || req.user?.sub;
    if (!approverId) {
      throw new Error("Approver ID not found in request");
    }
    return this.setScoresService.approveSetScore(
      id,
      approverId,
      body.approverComment,
      body.updatedScores,
    );
  }
}
