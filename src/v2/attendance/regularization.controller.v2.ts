import {
  Body,
  Controller,
  Get,
  Header,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthenticatedRequest, IAuthenticatedRequest } from '../common/interfaces';
import { RegularizationServiceV2 } from './regularization.service.v2';
import {
  CreateRegularizationDtoV2,
  RegularizationActionDtoV2,
  RegularizationListResponseDtoV2,
  RegularizationQueryDtoV2,
  RegularizationReportQueryDtoV2,
  RegularizationReportResponseDtoV2,
  RegularizationResponseDtoV2,
  RegularizationStatsResponseDtoV2,
} from './dto';
import { ApiResponseDto } from '../common/dto';
import { PermissionCodeV2 } from '../common/constants';
import { ObjectIdValidationPipe } from '../common/pipes/object-id-validation.pipe';
import { PermissionGuardV2 } from '../rbac/guards/permission.guard.v2';
import { RequirePermissionV2 } from '../rbac/decorators/require-permission.decorator.v2';

@ApiTags('Attendance Regularization V2')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('v2/attendance/regularization')
export class RegularizationControllerV2 {
  constructor(private readonly regularizationService: RegularizationServiceV2) {}

  // ============================================
  // REGULARIZATION REQUEST ENDPOINTS
  // ============================================

  @Post()
  @ApiOperation({
    summary: 'Create a new attendance regularization request',
    description: `
      Creates a new attendance regularization request for the authenticated user.
      If workflow (ar_workflow flag) is enabled, initializes the approval workflow.
      If workflow is disabled, sets status to pending_admin.
      
      The attendance record for the specified date is automatically fetched - no need to provide originalAttendanceId.
      
      Regularization type must be selected from master config (attendance_regularization_reason category).
      Available types are configured in the master config and may include options like:
      - Forgot to check in
      - Forgot to check out
      - Late check-in correction
      - System error
      - Other reasons
      
      Additional notes/remarks can be provided in the reason field for context.
    `,
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Regularization request created successfully',
    type: RegularizationResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Regularization already exists for this date',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failed',
  })
  async createRegularization(
    @Body() dto: CreateRegularizationDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<RegularizationResponseDtoV2> {
    return this.regularizationService.createRegularization(dto, req.user);
  }

  @Get('report/stats')
  @UseGuards(PermissionGuardV2)
  @RequirePermissionV2(PermissionCodeV2.REPORTS_REGULARIZATION_VIEW)
  @ApiOperation({
    summary: 'Get overall regularization statistics',
    description: `
      Returns overall regularization statistics without any filters.
      Includes total, pending, approved, rejected counts and approval rate for all time data.
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Regularization statistics retrieved successfully',
    type: ApiResponseDto<RegularizationStatsResponseDtoV2>,
  })
  async getRegularizationStats(
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiResponseDto<RegularizationStatsResponseDtoV2>> {
    return this.regularizationService.getRegularizationStats(req.user.organizationId);
  }

  @Get('report')
  @UseGuards(PermissionGuardV2)
  @RequirePermissionV2(PermissionCodeV2.REPORTS_REGULARIZATION_VIEW)
  @ApiOperation({
    summary: 'Get regularization report',
    description: `
      Returns paginated regularization report without stats.
      Filters: userId, department, status, regularizationType, startDate, endDate, month (YYYY-MM), year.
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Regularization report retrieved successfully',
    type: ApiResponseDto<RegularizationReportResponseDtoV2>,
  })
  async getRegularizationReport(
    @Req() req: AuthenticatedRequest,
    @Query() query: RegularizationReportQueryDtoV2,
  ): Promise<ApiResponseDto<RegularizationReportResponseDtoV2>> {
    return this.regularizationService.getRegularizationReport(req.user.organizationId, query);
  }

  @Get('report/csv')
  @UseGuards(PermissionGuardV2)
  @RequirePermissionV2(PermissionCodeV2.REPORTS_REGULARIZATION_VIEW)
  @Header('Content-Type', 'text/csv')
  @ApiOperation({
    summary: 'Download regularization report as CSV',
    description: `
      Returns the same data as the regularization report as a CSV file for download.
      Uses the same filters: userId, department, status, regularizationType, startDate, endDate, month, year.
      Export is limited to 10,000 rows. Filename: regularization-report-YYYY-MM-DD.csv
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'CSV file',
    content: { 'text/csv': {} },
  })
  async getRegularizationReportCsv(
    @Req() req: AuthenticatedRequest,
    @Query() query: RegularizationReportQueryDtoV2,
  ): Promise<StreamableFile> {
    const csv = await this.regularizationService.getRegularizationReportCsv(
      req.user.organizationId,
      query,
    );
    const dateStr = new Date().toISOString().slice(0, 10);
    const buffer = Buffer.from(csv, 'utf-8');
    return new StreamableFile(buffer, {
      type: 'text/csv',
      disposition: `attachment; filename="regularization-report-${dateStr}.csv"`,
    });
  }

  @Get()
  @ApiOperation({
    summary: 'Get regularization requests',
    description: `
      Returns regularization requests based on filters and user role.
      - Admin/SuperAdmin: Can see all regularization requests
      - Manager: Can see own and direct reportees' requests
      - Employee: Can see only their own requests
      Filters: search (user full name), regularizationType, statuses, dateFrom, dateTo, department (ObjectId), reporteesOnly.
      Response includes departmentId, departmentName, reportingManagerId, reportingManagerName, functionalManagerId, and functionalManagerName for each request.
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Regularization requests retrieved successfully',
    type: RegularizationListResponseDtoV2,
  })
  async getRegularizations(
    @Query() query: RegularizationQueryDtoV2,
    @Req() req: AuthenticatedRequest,
  ): Promise<RegularizationListResponseDtoV2> {
    return this.regularizationService.getRegularizations(query, req.user);
  }

  @Get('me')
  @ApiOperation({
    summary: 'Get my regularization requests',
    description: `
      Returns paginated regularization requests for the currently logged-in user only.
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Regularization requests retrieved successfully',
    type: RegularizationListResponseDtoV2,
  })
  async getMyRegularizations(
    @Req() req: AuthenticatedRequest,
    @Query('page') page: string | undefined = undefined,
    @Query('limit') limit: string | undefined = undefined,
  ): Promise<RegularizationListResponseDtoV2> {
    return this.regularizationService.getMyRegularizations(
      req.user,
      page ? parseInt(page, 10) : undefined,
      limit ? parseInt(limit, 10) : undefined,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get regularization request by ID' })
  @ApiParam({ name: 'id', description: 'Regularization request ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Regularization request retrieved successfully',
    type: RegularizationResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Regularization request not found',
  })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Access denied' })
  async getRegularizationById(
    @Param('id', ObjectIdValidationPipe) id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<RegularizationResponseDtoV2> {
    return this.regularizationService.getRegularizationById(id, req.user);
  }

  @Put('pullback/:id')
  @ApiOperation({
    summary: 'Pullback a regularization request',
    description: `
      Pulls back a pending regularization request before it is approved.
      - Only the requester can pullback their own pending requests
      - The request will no longer be available for approval
      - The approval instance status will be set to "pulled-back" with label "Pulled Back"
      - Cannot pullback requests that are already approved/rejected or completed
    `,
  })
  @ApiParam({ name: 'id', description: 'Regularization request ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Regularization request pulled back successfully',
    type: RegularizationResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Regularization request not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'You can only pullback your own requests',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Cannot pullback a request that is not pending or has already been processed',
  })
  async pullbackRegularization(
    @Param('id', ObjectIdValidationPipe) id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<RegularizationResponseDtoV2> {
    return this.regularizationService.pullbackRegularization(id, req.user);
  }

  @Put(':id/action')
  @ApiOperation({
    summary: 'Perform action on regularization request (approve/reject)',
    description: `
      Approves or rejects a regularization request.
      If workflow is enabled, processes through the workflow.
      If workflow is disabled, only admin can approve/reject.
      
      Upon approval, the attendance record is automatically updated:
      - For existing attendance: merges times and recalculates hours
      - For missing attendance: creates new record with regularized times
      
      Status labels after rejection:
      - rejected_l1: "Rejected by L1" (Reporting Manager)
      - rejected_l2: "Rejected by L2" (Functional Manager)
      - rejected: "Rejected by Admin"
    `,
  })
  @ApiParam({ name: 'id', description: 'Regularization request ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Action performed successfully',
    type: RegularizationResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Regularization request not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Not authorized to act',
  })
  async performAction(
    @Param('id', ObjectIdValidationPipe) id: string,
    @Body() dto: RegularizationActionDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<RegularizationResponseDtoV2> {
    return this.regularizationService.performAction(id, dto, req.user);
  }
}
