import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SurveyServiceV2 } from './survey.service.v2';
import { JwtAuthGuardV2 } from '../common';
import { AuthenticatedRequest, IAuthenticatedRequest } from '../common/interfaces';
import {
  DuplicateSurveyDto,
  SurveyRequestListResponseDtoV2,
  SurveyResponseDto,
  UpsertSurveyDto,
} from './dto/survey.dto.v2';
import { SurveyStatsResponseDto } from './dto/survey-stats.dto.v2';
import {
  ResponseFilterDto,
  SurveyFilterDto,
  SurveyReportFilterDto,
} from './dto/survey-filter.dto.v2';
import { SubmissionDto } from './dto/survey-submission.dto.v2';

@ApiTags('Survey V2')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuardV2)
@Controller('v2/surveys')
export class SurveyControllerV2 {
  constructor(private readonly surveyService: SurveyServiceV2) {}

  @Post('upsert')
  @ApiOperation({
    summary: 'Create or update a survey',
    description: 'If an ID is provided, updates existing survey. Otherwise, creates a new one.',
  })
  @ApiResponse({ status: HttpStatus.OK, type: SurveyResponseDto })
  async upsertSurvey(@Body() dto: UpsertSurveyDto, @Req() req: IAuthenticatedRequest) {
    return this.surveyService.upsert(dto, req.user.sub, req.user.organizationId);
  }

  @Get()
  @ApiOperation({
    summary: 'Get all surveys with filters and pagination',
    description:
      'Retrieves a list of surveys. Supports searching by title, filtering by status, and date range filtering based on creation date.',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Search by survey title',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['draft', 'published', 'template', 'inactive'],
  })
  @ApiQuery({
    name: 'fromDate',
    required: false,
    description: 'Filter surveys created after this date (ISO format)',
  })
  @ApiQuery({
    name: 'toDate',
    required: false,
    description: 'Filter surveys created before this date (ISO format)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Returns paginated surveys with creator details',
    type: SurveyRequestListResponseDtoV2,
  })
  async findAll(@Req() req: AuthenticatedRequest, @Query() filters: SurveyFilterDto) {
    return this.surveyService.findAll(req.user.organizationId, filters);
  }

  @Get('templates/dropdown')
  @ApiOperation({
    summary: 'Get list of survey templates for dropdown selection',
  })
  async getTemplateDropdown(@Req() req: AuthenticatedRequest) {
    return this.surveyService.getTemplateDropdown(req.user.organizationId);
  }

  @Get('stats/management')
  @ApiOperation({
    summary: 'Get management overview stats (Total, Published, Drafts, Templates)',
  })
  @ApiResponse({ status: HttpStatus.OK, type: SurveyStatsResponseDto })
  async surveyManagementStats(@Req() req: AuthenticatedRequest) {
    return this.surveyService.getSurveyManagementStats(req.user.organizationId);
  }

  // ==========================================
  // RESPONSE MANAGEMENT & ANALYTICS
  // ==========================================

  @Get('stats/responses')
  @ApiOperation({ summary: 'Get global response statistics' })
  async surveyResponsesStats(@Req() req: AuthenticatedRequest) {
    return this.surveyService.getResponsesStats(req.user.organizationId);
  }

  @Get('responses/all')
  async findAllSurveyResponse(
    @Req() req: AuthenticatedRequest,
    @Query() filters: ResponseFilterDto,
  ) {
    return this.surveyService.findAllResponses(req.user.organizationId, filters);
  }

  @Get('stats/insights/:id')
  @ApiOperation({
    summary: 'Get specific survey insights and question-wise data',
  })
  async insightStats(@Param('id') id: string, @Req() req: IAuthenticatedRequest) {
    return this.surveyService.getInsightStats(id, req.user.organizationId);
  }

  @Get('responses/:responseId')
  @ApiOperation({ summary: 'Get details of a specific survey response' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Response details retrieved',
  })
  async getResponseDetails(@Param('responseId') responseId: string) {
    return this.surveyService.getResponseDetails(responseId);
  }

  // ==========================================
  // USER / EMPLOYEE ENDPOINTS
  // ==========================================

  @Get('my-surveys')
  @ApiOperation({
    summary: 'Retrieve surveys assigned to or taken by the current user',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    type: String,
    description: 'Filter surveys by status code (e.g., In-progress, Completed)',
    example: 'completed',
  })
  @ApiResponse({
    status: 200,
    description: 'List of surveys retrieved successfully',
  })
  async findMySurveys(@Req() req: IAuthenticatedRequest, @Query('status') status?: string) {
    return this.surveyService.findUserSurveys(req.user.sub, status, req.user.organizationId);
  }

  @Get('my-surveys/stats')
  async MySurveyStats(@Req() req: IAuthenticatedRequest) {
    return this.surveyService.getUserSurveyStats(req.user.sub, req.user.organizationId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get survey details by ID' })
  @ApiParam({ name: 'id', description: 'Survey unique ID' })
  async findById(@Param('id') id: string) {
    return this.surveyService.findById(id);
  }

  @Patch(':id/status-toggle')
  @ApiOperation({
    summary: 'Toggle survey status between published and inactive',
  })
  async surveyStatusToggle(@Param('id') id: string) {
    return this.surveyService.toggleStatus(id);
  }

  @Post(':id/duplicate')
  @ApiOperation({
    summary: 'Duplicate a survey template',
    description: 'Creates a new draft survey based on an existing template.',
  })
  async duplicateTemplate(
    @Param('id') id: string,
    @Body() dto: DuplicateSurveyDto,
    @Req() req: IAuthenticatedRequest,
  ) {
    return this.surveyService.duplicate(id, dto.title, req.user.sub);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a survey' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Survey deleted successfully',
  })
  async surveyDelete(@Param('id') id: string) {
    return this.surveyService.delete(id);
  }

  @Get(':id/responses')
  @ApiOperation({
    summary: 'Get all employee responses/status for a specific survey',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['completed', 'in-progress', 'pending'],
  })
  @ApiQuery({ name: 'fromDate', required: false, type: String })
  @ApiQuery({ name: 'toDate', required: false, type: String })
  async getSurveyResponses(@Param('id') surveyId: string, @Query() filters: SurveyReportFilterDto) {
    return this.surveyService.getSurveyReport(surveyId, filters);
  }

  @Get(':id/for-submission')
  @ApiOperation({
    summary: 'Get survey details and user progress for taking the survey',
  })
  @ApiResponse({
    status: 200,
    description: 'Survey details with user progress',
  })
  async getSurveyForSubmission(@Param('id') id: string, @Req() req: IAuthenticatedRequest) {
    return this.surveyService.getSurveyForSubmission(id, req.user.sub, req.user.organizationId);
  }

  @Post(':id/progress')
  async saveSurveyProgress(
    @Param('id') id: string,
    @Body() progressData: SubmissionDto,
    @Req() req: IAuthenticatedRequest,
  ) {
    return this.surveyService.saveProgress(req.user.sub, id, progressData, req.user.organizationId);
  }

  @Post(':id/save-exit')
  @ApiOperation({ summary: 'Save survey progress and exit' })
  @ApiResponse({
    status: 200,
    description: 'Progress saved successfully to database and cache',
  })
  async saveAndExit(
    @Param('id') surveyId: string,
    @Body() progressData: SubmissionDto,
    @Req() req: IAuthenticatedRequest,
  ) {
    return this.surveyService.saveAndExit(
      req.user.sub,
      surveyId,
      progressData,
      req.user.organizationId,
    );
  }

  @Post(':id/submit')
  async surveySubmission(
    @Param('id') id: string,
    @Body() dto: SubmissionDto,
    @Req() req: IAuthenticatedRequest,
  ) {
    return this.surveyService.submit(req.user.sub, id, dto, req.user.organizationId);
  }
}
