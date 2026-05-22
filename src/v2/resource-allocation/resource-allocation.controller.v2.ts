import {
  BadRequestException,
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
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import {
  CreateResourceAllocationDtoV2,
  ResourceAllocationQueryDtoV2,
  ResourceReportQueryDtoV2,
} from './dto/resource-allocation.dto.v2';
import { ResourceAllocationServiceV2 } from './resource-allocation.service.v2';
import { CreateProjectDtoV2, UpdateProjectDtoV2 } from './dto/project.dto.v2';
import {
  ProjectFiltersDtoV2,
  ProjectListResponseDtoV2,
  ProjectReportQueryDtoV2,
} from './dto/project-filters.dto.v2';
import { IAuthenticatedRequest, JwtAuthGuardV2 } from '../common';
import { PermissionCode, PermissionGuardV2, RequirePermissionV2 } from '../rbac';
import { Types } from 'mongoose';

@ApiTags('Resource Allocation V2')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
@Controller('v2/resource-management')
export class ResourceAllocationControllerV2 {
  constructor(private readonly resourceService: ResourceAllocationServiceV2) {}

  @Post('allocation')
  @RequirePermissionV2(PermissionCode.RESOURCE_MANAGEMENT_MANAGE)
  @ApiOperation({ summary: 'Create or update resource allocation' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Allocation saved successfully',
  })
  async upsertAllocation(
    @Body() dto: CreateResourceAllocationDtoV2,
    @Req() req: IAuthenticatedRequest,
  ) {
    const organizationId = req.user?.organizationId;
    if (!organizationId)
      throw new BadRequestException('organizationId is required in the user context.');
    const assignmentData = {
      ...dto,
      assignedBy: new Types.ObjectId(req.user.sub),
    };
    return this.resourceService.upsertAllocation(assignmentData, organizationId);
  }

  @Get('allocation')
  @RequirePermissionV2(PermissionCode.RESOURCE_MANAGEMENT_VIEW)
  @ApiOperation({ summary: 'Get all resource allocations with filters' })
  async findAll(@Query() query: ResourceAllocationQueryDtoV2, @Req() req: IAuthenticatedRequest) {
    const organizationId = req.user?.organizationId || undefined;
    return this.resourceService.findAll(query, organizationId);
  }

  @Get('allocation/stats')
  @RequirePermissionV2(PermissionCode.RESOURCE_MANAGEMENT_VIEW)
  @ApiOperation({ summary: 'Get high-level allocation statistics' })
  async getResourceStats(@Req() req: IAuthenticatedRequest) {
    const organizationId = req.user?.organizationId || undefined;
    return this.resourceService.getStats(organizationId);
  }

  @Delete('allocation/:id')
  @RequirePermissionV2(PermissionCode.RESOURCE_MANAGEMENT_MANAGE)
  @ApiOperation({ summary: 'Remove a resource from a project' })
  @ApiParam({ name: 'id', description: 'Allocation ID' })
  async delete(@Param('id') id: string, @Req() req: IAuthenticatedRequest) {
    const organizationId = req.user?.organizationId || undefined;
    return this.resourceService.deleteAllocation(id, organizationId);
  }

  @Get('allocation/:userId')
  @RequirePermissionV2(PermissionCode.RESOURCE_MANAGEMENT_VIEW)
  @ApiOperation({ summary: 'Get all project allocations for a specific user' })
  async getProjectsByUserId(@Param('userId') userId: string, @Req() req: IAuthenticatedRequest) {
    const organizationId = req.user?.organizationId || undefined;
    return this.resourceService.findResourceDetailsById(userId, organizationId);
  }

  @Post('project')
  @RequirePermissionV2(PermissionCode.PROJECT_MANAGEMENT_MANAGE)
  @ApiOperation({ summary: 'Create a new project' })
  @ApiResponse({ status: HttpStatus.CREATED, type: CreateProjectDtoV2 })
  async createProject(@Body() dto: CreateProjectDtoV2, @Req() req: IAuthenticatedRequest) {
    const organizationId = req.user?.organizationId;
    if (!organizationId)
      throw new BadRequestException('organizationId is required in the user context.');
    return this.resourceService.createProject(
      {
        ...dto,
        createdBy: new Types.ObjectId(req.user.sub),
      },
      organizationId,
    );
  }

  @Get('project')
  @RequirePermissionV2(PermissionCode.PROJECT_MANAGEMENT_VIEW)
  @ApiOperation({ summary: 'List projects with pagination and filters' })
  @ApiResponse({ status: HttpStatus.OK, type: ProjectListResponseDtoV2 })
  async findAllProject(@Query() filters: ProjectFiltersDtoV2, @Req() req: IAuthenticatedRequest) {
    const organizationId = req.user?.organizationId || undefined;
    return this.resourceService.findAllProjects(filters, organizationId);
  }

  @Get('project/dropdown')
  @RequirePermissionV2(PermissionCode.PROJECT_MANAGEMENT_VIEW)
  @ApiOperation({ summary: 'Get simplified project list for dropdowns' })
  async getProjectDropdown(@Req() req: IAuthenticatedRequest) {
    const organizationId = req.user?.organizationId || undefined;
    const data = await this.resourceService.getProjectDropdown(organizationId);
    return { success: true, data };
  }

  @Get('project/stats')
  @RequirePermissionV2(PermissionCode.PROJECT_MANAGEMENT_VIEW)
  async getProjectStats(@Req() req: IAuthenticatedRequest) {
    const organizationId = req.user?.organizationId || undefined;
    return this.resourceService.getProjectStats(organizationId);
  }

  @Get('project/:id')
  @RequirePermissionV2(PermissionCode.PROJECT_MANAGEMENT_VIEW)
  @ApiOperation({ summary: 'Get detailed project information by ID' })
  async findProjectById(@Param('id') id: string, @Req() req: IAuthenticatedRequest) {
    const organizationId = req.user?.organizationId || undefined;
    return this.resourceService.findProjectById(id, organizationId);
  }

  @Patch('project/:id')
  @RequirePermissionV2(PermissionCode.PROJECT_MANAGEMENT_MANAGE)
  @ApiOperation({ summary: 'Update project details and resource list' })
  async updateProject(
    @Param('id') id: string,
    @Body() dto: UpdateProjectDtoV2,
    @Req() req: IAuthenticatedRequest,
  ) {
    const organizationId = req.user?.organizationId || undefined;
    return this.resourceService.updateProject(id, dto, organizationId);
  }

  @Delete('project/:id')
  @RequirePermissionV2(PermissionCode.PROJECT_MANAGEMENT_MANAGE)
  @ApiOperation({ summary: 'Soft delete/Remove a project' })
  async removeProject(@Param('id') id: string, @Req() req: IAuthenticatedRequest) {
    const organizationId = req.user?.organizationId || undefined;
    return this.resourceService.deleteProject(id, organizationId);
  }

  @Get('allocation/report/download')
  @RequirePermissionV2(PermissionCode.RESOURCE_MANAGEMENT_VIEW)
  @ApiOperation({ summary: 'Download resource allocation Excel report' })
  async downloadReport(
    @Res() res: Response,
    @Query() query: ResourceReportQueryDtoV2,
    @Req() req: IAuthenticatedRequest,
  ) {
    const organizationId = req.user?.organizationId || undefined;
    const buffer = await this.resourceService.generateResourceExcel(query, organizationId);

    const dateStamp = new Date().toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    });

    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="Resource_Report_${dateStamp}.xlsx"`,
      'Content-Length': buffer.length,
    });
    res.send(buffer);
  }

  @Get('project/report/download')
  @RequirePermissionV2(PermissionCode.PROJECT_MANAGEMENT_VIEW)
  async downloadProjectReport(
    @Res() res: Response,
    @Query() query: ProjectReportQueryDtoV2,
    @Req() req: IAuthenticatedRequest,
  ) {
    const organizationId = req.user?.organizationId || undefined;
    const buffer = await this.resourceService.generateProjectExcel(query, organizationId);

    const dateStamp = new Date().toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    });

    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="Project_Allocation_Report_${dateStamp}.xlsx"`,
      'Content-Length': buffer.length,
    });

    res.send(buffer);
  }

  @Get('project-analytics')
  @RequirePermissionV2(PermissionCode.PROJECT_MANAGEMENT_VIEW)
  @ApiOperation({
    summary: 'Get complex project health and allocation analytics',
  })
  async getProjectAnalytics(@Req() req: IAuthenticatedRequest) {
    const organizationId = req.user?.organizationId || undefined;
    return this.resourceService.getAnalytics(organizationId);
  }
}
