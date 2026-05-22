import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../common/interfaces';
import { TimesheetServiceV2 } from './timesheet.service.v2';
import {
  CreateTimesheetDtoV2,
  TimesheetActionDtoV2,
  TimesheetListResponseDtoV2,
  TimesheetQueryDtoV2,
  TimesheetResponseDtoV2,
  TimesheetStatsResponseDtoV2,
  UpdateTimesheetDtoV2,
} from './dto';
import { JwtAuthGuardV2 } from '../common';

@ApiTags('Timesheet V2')
@Controller('v2/timesheet')
@UseGuards(JwtAuthGuardV2)
@ApiBearerAuth('access-token')
export class TimesheetControllerV2 {
  constructor(private readonly timesheetService: TimesheetServiceV2) {}

  @Post()
  @ApiOperation({
    summary: 'Create a timesheet (draft)',
    description: 'Creates a new timesheet for the authenticated user. Saved as draft.',
  })
  @ApiResponse({
    status: 201,
    description: 'Timesheet created successfully',
  })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({
    status: 409,
    description: 'Timesheet already exists for this date',
  })
  async create(
    @Body() dto: CreateTimesheetDtoV2,
    @Request() req: AuthenticatedRequest,
  ): Promise<TimesheetResponseDtoV2> {
    if (!req.user?.organizationId) {
      // Keep behavior aligned with workflow modules: POST requires org in user context
      throw new BadRequestException(
        'organizationId is required in user context for this operation.',
      );
    }
    return this.timesheetService.create(dto, req.user);
  }

  @Get()
  @ApiOperation({
    summary: 'List timesheets with filters',
    description:
      'Returns timesheets based on filters and role. Admin: all; Manager: self + reportees; Employee: self only. For approvals, use the dynamic workflow endpoint GET /api/v2/workflow/pending (not timesheet filters). Response includes reportingManagerId, reportingManagerName, functionalManagerId, and functionalManagerName for each timesheet.',
  })
  @ApiResponse({
    status: 200,
    description: 'Timesheets retrieved successfully',
  })
  async list(
    @Query() query: TimesheetQueryDtoV2,
    @Request() req: AuthenticatedRequest,
  ): Promise<TimesheetListResponseDtoV2> {
    return this.timesheetService.list(query, req.user);
  }

  @Get('my')
  @ApiOperation({
    summary: 'Get my timesheets',
    description: 'Returns timesheets for the authenticated user only.',
  })
  @ApiResponse({ status: 200, description: 'My timesheets retrieved' })
  async getMy(
    @Query() query: TimesheetQueryDtoV2,
    @Request() req: AuthenticatedRequest,
  ): Promise<TimesheetListResponseDtoV2> {
    return this.timesheetService.getMy(query, req.user);
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Get timesheet stats',
    description:
      'Returns aggregated stats for the current user only (total hours, approved hours, this month, pending count and trend)',
  })
  @ApiResponse({ status: 200, description: 'Stats retrieved' })
  async getStats(@Request() req: AuthenticatedRequest): Promise<TimesheetStatsResponseDtoV2> {
    return this.timesheetService.getStats(req.user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get timesheet by ID' })
  @ApiParam({ name: 'id', description: 'Timesheet ID' })
  @ApiResponse({ status: 200, description: 'Timesheet retrieved' })
  @ApiResponse({ status: 404, description: 'Timesheet not found' })
  async getById(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
  ): Promise<TimesheetResponseDtoV2> {
    return this.timesheetService.getById(id, req.user);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update a timesheet',
    description: 'Only draft timesheets can be updated.',
  })
  @ApiParam({ name: 'id', description: 'Timesheet ID' })
  @ApiResponse({ status: 200, description: 'Timesheet updated' })
  @ApiResponse({ status: 400, description: 'Only draft can be updated' })
  @ApiResponse({ status: 404, description: 'Timesheet not found' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateTimesheetDtoV2,
    @Request() req: AuthenticatedRequest,
  ): Promise<TimesheetResponseDtoV2> {
    return this.timesheetService.update(id, dto, req.user);
  }

  @Post(':id/submit')
  @ApiOperation({
    summary: 'Submit timesheet for approval',
    description: 'Submits a draft timesheet. Initializes workflow if feature flag is enabled.',
  })
  @ApiParam({ name: 'id', description: 'Timesheet ID' })
  @ApiResponse({ status: 200, description: 'Timesheet submitted' })
  @ApiResponse({ status: 400, description: 'Only draft can be submitted' })
  @ApiResponse({ status: 404, description: 'Timesheet not found' })
  async submit(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
  ): Promise<TimesheetResponseDtoV2> {
    if (!req.user?.organizationId) {
      throw new BadRequestException(
        'organizationId is required in user context for this operation.',
      );
    }
    return this.timesheetService.submit(id, req.user);
  }

  @Post(':id/action')
  @ApiOperation({
    summary: 'Approve or reject a timesheet',
    description: 'Available to the current actor (approver) or admin.',
  })
  @ApiParam({ name: 'id', description: 'Timesheet ID' })
  @ApiResponse({ status: 200, description: 'Action applied' })
  @ApiResponse({ status: 400, description: 'Timesheet not in pending state' })
  @ApiResponse({ status: 403, description: 'Not authorized to act' })
  @ApiResponse({ status: 404, description: 'Timesheet not found' })
  async performAction(
    @Param('id') id: string,
    @Body() dto: TimesheetActionDtoV2,
    @Request() req: AuthenticatedRequest,
  ): Promise<TimesheetResponseDtoV2> {
    if (!req.user?.organizationId) {
      throw new BadRequestException(
        'organizationId is required in user context for this operation.',
      );
    }
    return this.timesheetService.performAction(id, dto, req.user);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete a timesheet',
    description: 'Only draft timesheets can be deleted.',
  })
  @ApiParam({ name: 'id', description: 'Timesheet ID' })
  @ApiResponse({ status: 200, description: 'Timesheet deleted' })
  @ApiResponse({ status: 400, description: 'Only draft can be deleted' })
  @ApiResponse({ status: 404, description: 'Timesheet not found' })
  async delete(@Param('id') id: string, @Request() req: AuthenticatedRequest): Promise<void> {
    return this.timesheetService.delete(id, req.user);
  }
}
