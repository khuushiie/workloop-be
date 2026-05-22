import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuardV2 } from '../common/guards/jwt-auth-v2.guard';
import { IAuthenticatedRequest } from '../common/interfaces';
import {
  ApproveScoreDtoV2,
  AssignmentListQueryDtoV2,
  AssignmentResponseDtoV2,
  BulkCreateAssignmentDtoV2,
  BulkUpsertScoresDtoV2,
  CreateAssignmentDtoV2,
  CreateKpiDtoV2,
  CreateKpiSetDtoV2,
  CreateScoreDtoV2,
  KpiListQueryDtoV2,
  KpiResponseDtoV2,
  KpiScoringQueryDtoV2,
  KpiSetQueryDtoV2,
  KpiSetResponseDtoV2,
  KpiStatsResponseDtoV2,
  ScoreQueryDtoV2,
  ScoreResponseDtoV2,
  UpdateKpiDtoV2,
  UpdateKpiSetDtoV2,
} from './dto';
import { ScoringContextQueryDtoV2 } from './dto/scoring-context-query.dto.v2';
import { KpiServiceV2 } from './kpi.service.v2';
import { KpiSetServiceV2 } from './kpi-set.service.v2';
import { KpiSetAssignmentServiceV2 } from './kpi-set-assignment.service.v2';
import { KpiSetScoreServiceV2 } from './kpi-set-score.service.v2';
import { KpiMyPerformanceServiceV2 } from './kpi-my-performance.service.v2';

@ApiTags('KPI V2')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuardV2)
@Controller('v2/kpi')
export class KpiControllerV2 {
  constructor(
    private readonly kpiService: KpiServiceV2,
    private readonly kpiSetService: KpiSetServiceV2,
    private readonly assignmentService: KpiSetAssignmentServiceV2,
    private readonly scoreService: KpiSetScoreServiceV2,
    private readonly myPerformanceService: KpiMyPerformanceServiceV2,
  ) {}

  // ========================================
  // KPI STATS (no ID required)
  // ========================================

  @Get('stats')
  @ApiOperation({
    summary: 'Get KPI dashboard stats',
    description:
      'Returns numerical counts: total active sets, total active KPIs, total active employees, total users with active assignments',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Stats retrieved successfully',
    type: KpiStatsResponseDtoV2,
  })
  async getKpiStats(@Req() req: IAuthenticatedRequest): Promise<KpiStatsResponseDtoV2> {
    return this.kpiService.getStats(req.user?.organizationId ?? undefined);
  }

  // ========================================
  // KPI CRUD ENDPOINTS
  // ========================================

  @Post('kpis')
  @ApiOperation({ summary: 'Create a new KPI' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'KPI created successfully',
    type: KpiResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'KPI code already exists',
  })
  async createKpi(
    @Body() dto: CreateKpiDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<KpiResponseDtoV2> {
    const orgId = req.user?.organizationId;
    if (!orgId) throw new BadRequestException('organizationId is required in the user context.');
    return this.kpiService.createKpi(dto, orgId);
  }

  @Get('kpis')
  @ApiOperation({ summary: 'Get list of KPIs with filters and pagination' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'KPI list retrieved successfully',
  })
  async getKpis(@Query() query: KpiListQueryDtoV2, @Req() req: IAuthenticatedRequest) {
    return this.kpiService.getKpis(query, req.user?.organizationId ?? undefined);
  }

  @Put('kpis/:id')
  @ApiOperation({ summary: 'Update KPI' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'KPI updated successfully',
    type: KpiResponseDtoV2,
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'KPI not found' })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'KPI code already exists',
  })
  async updateKpi(
    @Param('id') id: string,
    @Body() dto: UpdateKpiDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<KpiResponseDtoV2> {
    return this.kpiService.updateKpi(id, dto, req.user?.organizationId ?? undefined);
  }

  @Delete('kpis/:id')
  @ApiOperation({
    summary: 'Soft-delete KPI',
    description:
      'Sets isDeleted to true. The KPI remains in the table but is excluded from all list/get queries.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'KPI deleted successfully',
    schema: { type: 'object', properties: { message: { type: 'string' } } },
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'KPI not found' })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid KPI ID format',
  })
  async deleteKpi(
    @Param('id') id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<{ message: string }> {
    return this.kpiService.deleteKpi(id, req.user?.organizationId ?? undefined);
  }

  // ========================================
  // KPI SET CRUD ENDPOINTS
  // ========================================

  @Post('sets')
  @ApiOperation({ summary: 'Create a new KPI Set' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'KPI Set created successfully',
    type: KpiSetResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'KPI Set code already exists',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid KPI IDs or validation error',
  })
  async createKpiSet(
    @Body() dto: CreateKpiSetDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<KpiSetResponseDtoV2> {
    const orgId = req.user?.organizationId;
    if (!orgId) throw new BadRequestException('organizationId is required in the user context.');
    return this.kpiSetService.createKpiSet(dto, orgId);
  }

  @Get('kpi-sets')
  @ApiOperation({
    summary: 'Get KPI sets with filters',
    description: `
      Returns all KPI sets with optional filtering by timeline/period.
      Used for fetching available KPI sets for assignment.
      
      Features:
      - Filter by period/timeline (WEEKLY, MONTHLY, YEARLY)
      - Filter by active status
      - Optionally include full KPI details (includeKpis=true)
      
      If no period is specified, returns all sets.
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'KPI sets retrieved successfully',
  })
  async getKpiSets(@Query() query: KpiSetQueryDtoV2, @Req() req: IAuthenticatedRequest) {
    return this.kpiSetService.getKpiSets(query, req.user?.organizationId ?? undefined);
  }

  @Get('sets/:id')
  @ApiOperation({ summary: 'Get KPI Set by ID with populated KPIs' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'KPI Set retrieved successfully',
    type: KpiSetResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'KPI Set not found',
  })
  async getKpiSetById(
    @Param('id') id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<KpiSetResponseDtoV2> {
    return this.kpiSetService.getKpiSetById(id, req.user?.organizationId ?? undefined);
  }

  @Put('sets/:id')
  @ApiOperation({ summary: 'Update KPI Set' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'KPI Set updated successfully',
    type: KpiSetResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'KPI Set not found',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'KPI Set code already exists',
  })
  async updateKpiSet(
    @Param('id') id: string,
    @Body() dto: UpdateKpiSetDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<KpiSetResponseDtoV2> {
    return this.kpiSetService.updateKpiSet(id, dto, req.user?.organizationId ?? undefined);
  }

  @Delete('sets/:id')
  @ApiOperation({
    summary: 'Soft-delete KPI Set',
    description: 'Sets isDeleted to true. The set is excluded from all list/get queries.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'KPI Set deleted successfully',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'KPI Set not found',
  })
  async deleteKpiSet(@Param('id') id: string, @Req() req: IAuthenticatedRequest) {
    return this.kpiSetService.deleteKpiSet(id, req.user?.organizationId ?? undefined);
  }

  // ========================================
  // ASSIGNMENT CRUD ENDPOINTS
  // ========================================

  @Post('assignments')
  @ApiOperation({ summary: 'Create a single assignment' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Assignment created successfully',
    type: AssignmentResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Assignment already exists',
  })
  async createAssignment(
    @Body() dto: CreateAssignmentDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<AssignmentResponseDtoV2> {
    const orgId = req.user?.organizationId;
    if (!orgId) throw new BadRequestException('organizationId is required in the user context.');
    return this.assignmentService.createAssignment(dto, orgId);
  }

  @Post('assignments/bulk')
  @ApiOperation({ summary: 'Bulk create assignments' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Bulk assignments created successfully',
  })
  async bulkCreateAssignments(
    @Body() dto: BulkCreateAssignmentDtoV2,
    @Req() req: IAuthenticatedRequest,
  ) {
    const orgId = req.user?.organizationId;
    if (!orgId) throw new BadRequestException('organizationId is required in the user context.');
    return this.assignmentService.bulkCreateAssignments(dto, orgId);
  }

  @Get('set-assignments')
  @ApiOperation({
    summary: 'Get paginated KPI assignments',
    description: `
      Returns a paginated list of users with their assigned KPI sets.
      Used for the KPI Assignment page to display all users and their assignments.
      
      Features:
      - Pagination support (page, limit)
      - Search by user name, email, or employee ID
      - Filter by department
      - Filter by assignment status (ACTIVE/INACTIVE)
      
      Response includes:
      - User details (name, email, department, position)
      - Assigned sets with details (code, name, timeline, status)
      - Count of active/inactive sets per user
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Assignment list retrieved successfully',
  })
  async getAssignmentsList(
    @Query() query: AssignmentListQueryDtoV2,
    @Req() req: IAuthenticatedRequest,
  ) {
    return this.assignmentService.getAssignmentsList(query, req.user?.organizationId ?? undefined);
  }

  @Get('kpi-scoring')
  @ApiOperation({
    summary: 'KPI Scoring – users you can score',
    description: `
      Returns a paginated list of users the current user is allowed to score (set-based KPI scoring page).
      Role-based visibility:
      - Admin/SuperAdmin: see everyone
      - Reporting manager or Functional manager: see only direct reportees (users who have you as reporting or functional manager)
      - Other users: see no one (empty list)
      Supports same filters as set-assignments: pagination, search, department, reportingManager, functionalManager.
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'KPI scoring list retrieved successfully',
  })
  async getKpiScoringList(@Query() query: KpiScoringQueryDtoV2, @Req() req: IAuthenticatedRequest) {
    return this.assignmentService.getKpiScoringList(
      req.user,
      query,
      req.user?.organizationId ?? undefined,
    );
  }

  @Delete('assignments/:id')
  @ApiOperation({ summary: 'Delete assignment' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Assignment deleted successfully',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Assignment not found',
  })
  async deleteAssignment(@Param('id') id: string, @Req() req: IAuthenticatedRequest) {
    return this.assignmentService.deleteAssignment(id, req.user?.organizationId ?? undefined);
  }

  // ========================================
  // SCORE CRUD ENDPOINTS
  // ========================================

  @Post('scores')
  @ApiOperation({ summary: 'Create a new score' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Score created successfully',
    type: ScoreResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Score already exists for this period',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid KPI completion status or validation error',
  })
  async createScore(@Body() dto: CreateScoreDtoV2, @Req() req: IAuthenticatedRequest) {
    const actor = req.user ? { role: req.user.role, sub: req.user.sub } : undefined;
    return this.scoreService.createScore(dto, actor, req.user?.organizationId ?? undefined);
  }

  @Post('scores/bulk')
  @ApiOperation({
    summary: 'Bulk upsert scores (create or update all sets in one request)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Scores created/updated successfully',
    schema: {
      type: 'object',
      properties: {
        data: {
          type: 'array',
          items: { $ref: '#/components/schemas/ScoreResponseDtoV2' },
        },
        created: { type: 'number' },
        updated: { type: 'number' },
        skipped: { type: 'number' },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation error',
  })
  async bulkUpsertScores(@Body() dto: BulkUpsertScoresDtoV2, @Req() req: IAuthenticatedRequest) {
    const actor = req.user ? { role: req.user.role, sub: req.user.sub } : undefined;
    return this.scoreService.bulkUpsertScores(dto, actor, req.user?.organizationId ?? undefined);
  }

  @Get('scoring-context')
  @ApiOperation({
    summary: 'Get scoring context (all sets + scores for user and period in one call)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Sets and scores for the scoring modal',
    schema: {
      type: 'object',
      properties: {
        sets: {
          type: 'array',
          items: { $ref: '#/components/schemas/KpiSetResponseDtoV2' },
        },
        scores: {
          type: 'array',
          items: { $ref: '#/components/schemas/ScoreResponseDtoV2' },
        },
      },
    },
  })
  async getScoringContext(
    @Query() query: ScoringContextQueryDtoV2,
    @Req() req: IAuthenticatedRequest,
  ) {
    return this.scoreService.getScoringContext({
      userId: query.userId,
      periodStart: query.periodStart,
      periodEnd: query.periodEnd,
      timeline: query.timeline,
      organizationId: req.user?.organizationId ?? undefined,
    });
  }

  @Get('scores')
  @ApiOperation({ summary: 'Get scores with filters and pagination' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Score list retrieved successfully',
  })
  async getScores(@Query() query: ScoreQueryDtoV2, @Req() req: IAuthenticatedRequest) {
    return this.scoreService.getScores(query, req.user?.organizationId ?? undefined);
  }

  @Get('scores/user/:userId')
  @ApiOperation({ summary: 'Get user score history' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User score history retrieved successfully',
    type: [ScoreResponseDtoV2],
  })
  async getUserScoreHistory(
    @Param('userId') userId: string,
    @Req() req: IAuthenticatedRequest,
    @Query('setId') setId?: string,
  ): Promise<ScoreResponseDtoV2[]> {
    return this.scoreService.getUserScoreHistory(
      userId,
      { setId },
      req.user?.organizationId ?? undefined,
    );
  }

  @Delete('scores/:id')
  @ApiOperation({ summary: 'Delete score (only if PENDING)' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Score deleted successfully',
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Score not found' })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Cannot delete approved/rejected score',
  })
  async deleteScore(@Param('id') id: string, @Req() req: IAuthenticatedRequest) {
    return this.scoreService.deleteScore(id, req.user?.organizationId ?? undefined);
  }

  @Post('scores/:id/approve')
  @ApiOperation({ summary: 'Approve or reject score' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Score approval status updated successfully',
    type: ScoreResponseDtoV2,
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Score not found' })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Score already approved/rejected',
  })
  async approveScore(
    @Param('id') id: string,
    @Body() dto: ApproveScoreDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<ScoreResponseDtoV2> {
    return this.scoreService.approveScore(
      id,
      dto,
      req.user.sub,
      req.user?.role,
      req.user?.organizationId ?? undefined,
    );
  }

  @Get('user-details/:userId')
  @ApiOperation({
    summary: 'Get my performance / user performance details (v2)',
    description:
      'Returns user profile, assignments, KPI history (weekly/monthly/yearly), leaderboard, achievements. Use own userId for My Performance; admins can use any userId. Optional completionTrendTimeline and completionTrendOffset trigger refetch for Set Completion Trend (monthly/quarterly/yearly and period offset).',
  })
  @ApiQuery({
    name: 'completionTrendTimeline',
    required: false,
    enum: ['monthly', 'quarterly', 'yearly'],
    description: 'Set Completion Trend filter; when changed, frontend refetches for the chart.',
  })
  @ApiQuery({
    name: 'completionTrendOffset',
    required: false,
    type: Number,
    description: 'Period offset for Set Completion Trend (0 = current month/quarter/year).',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User performance details',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Not allowed to view this user',
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'User not found' })
  async getUserDetails(
    @Param('userId') userId: string,
    @Req() req: IAuthenticatedRequest,
    @Query('completionTrendTimeline') completionTrendTimeline?: string,
    @Query('completionTrendOffset') completionTrendOffset?: string,
  ) {
    const viewerId = req.user?.sub ?? '';
    const viewerRole = req.user?.role;
    return this.myPerformanceService.getMyPerformance(userId, {
      viewerId,
      viewerRole,
      onlyApprovedScores: undefined,
      completionTrendTimeline: completionTrendTimeline ?? undefined,
      completionTrendOffset:
        completionTrendOffset !== undefined && completionTrendOffset !== ''
          ? Number.parseInt(completionTrendOffset, 10)
          : undefined,
      organizationId: req.user?.organizationId ?? undefined,
    });
  }
}
