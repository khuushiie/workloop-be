import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  Request,
  Res,
  HttpException,
} from "@nestjs/common";
import { AllocatedResourceResponse, ResourceAllocationService } from "./resource-allocation.service";
import { CreateProjectDto, UpdateProjectDto } from "./dto/project.dto";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { PermissionGuard } from "../rbac/guards/permission.guard";
import { RequirePermission } from "../rbac/decorators/require-permission.decorator";
import { CreateResourceAllocationDto } from "./dto/resource-allocation.dto";
import { ProjectFiltersDto, ProjectListResponseDto } from "./dto/projectFilters.dto";
import { ApiResponse } from "@nestjs/swagger";
import { Response } from 'express';

@Controller("resource-management")
@UseGuards(JwtAuthGuard, PermissionGuard)
export class ResourceAllocationController {
  constructor(private readonly resourceService: ResourceAllocationService) {}

  @Post('allocation')
  @RequirePermission('RESOURCE_MANAGEMENT_MANAGE')
  async upsertAllocation(@Body() createResourceDto: CreateResourceAllocationDto) {
    return this.resourceService.upsertAllocation(createResourceDto);
  }

  @Get('allocation/stats')
  @RequirePermission('RESOURCE_MANAGEMENT_VIEW')
  async getResourceStats() {
    return this.resourceService.getStats();
  }

  @Delete('allocation/:id')
  @RequirePermission('RESOURCE_MANAGEMENT_MANAGE')
  async delete(@Param('id') id: string) {
    return this.resourceService.deleteAllocation(id);
  }

  @Get('allocation')
  @RequirePermission('RESOURCE_MANAGEMENT_VIEW')
  async findAll(
    @Query('userIds') userIds?: string | string[],
    @Query('search') search?: string,
    @Query('role') role?: string,
    @Query('designation') designation?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('isAllocated') isAllocated?: boolean,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {

    const idArray = Array.isArray(userIds) 
        ? userIds 
        : (userIds ? userIds.split(',').map(id => id.trim()) : []);

    return this.resourceService.findAll({
      userIds: idArray,
      search,
      role,
      designation,
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined,
      isAllocated: isAllocated,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 10,
    });
  }

  @Get("allocation/:userId")
  @RequirePermission("RESOURCE_MANAGEMENT_VIEW")
  async getProjectsByUserId(@Param("userId") userId: string) {
    return this.resourceService.findResourceDetailsById(userId);
  }

  @Get('allocation/report/download')
  @RequirePermission('RESOURCE_MANAGEMENT_VIEW')
  async downloadReport(
      @Res() res: Response,
      @Query('startDate') startDate?: string,
      @Query('endDate') endDate?: string,
      @Query('userIds') userIds?: string | string[],
      @Query('search') search?: string,
      @Query('role') role?: string,
  ) {
     const idArray = Array.isArray(userIds) 
        ? userIds 
        : (userIds ? userIds.split(',').map(id => id.trim()) : []);

      const buffer = await this.resourceService.generateResourceExcel(
          startDate, 
          endDate, 
          idArray, 
          search, 
          role
      );

     const dateStamp = new Date().toLocaleDateString('en-CA', {
       timeZone: 'Asia/Kolkata'
     });

      res.set({
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="Resource_Allocation_Report_${dateStamp}.xlsx"`,
          'Content-Length': buffer.length,
      });

      res.send(buffer);
  }

  @Get('project/report/download')
  @RequirePermission('PROJECT_MANAGEMENT_VIEW')
  async downloadProjectReport(
    @Res() res: Response,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('search') search?: string,
    @Query('domain') domain?: string,
    @Query('category') category?: string,
    @Query('status') status?: string,
    @Query('role') role?: string,
  ) {
      const buffer = await this.resourceService.generateProjectExcel({
        startDate,
        endDate,
        search,
        domain,
        category,
        status,
        role
      });

      const dateStamp = new Date().toLocaleDateString('en-CA', {
        timeZone: 'Asia/Kolkata'
      });

      res.set({
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="Project_Allocation_Report_${dateStamp}.xlsx"`,
        'Content-Length': buffer.length,
      });

      res.send(buffer);
    }

  @Get('allocation/utilization/:userId')
  @RequirePermission('RESOURCE_MANAGEMENT_VIEW')
  async getUtilization(@Param('userId') userId: string) {
    return this.resourceService.getUtilization(userId);
  }

  @Post('project')
  @RequirePermission("PROJECT_MANAGEMENT_MANAGE")
  async createProject(@Body() createProjectDto: CreateProjectDto) {
    return this.resourceService.createProject(createProjectDto);
  }

  @Get('project')
  @RequirePermission("PROJECT_MANAGEMENT_VIEW")
  @ApiResponse({ status: 200, type: () => ProjectListResponseDto })
  async findAllProject(
    @Query() filters: ProjectFiltersDto
  ) {

    return this.resourceService.findAllProjects(filters);
  }

  @Get('project/dropdown')
  @RequirePermission('PROJECT_MANAGEMENT_VIEW')
  async getProjectDropdown() {
    const data = await this.resourceService.getProjectDropdown();
    return {
      success: true,
      data,
    };
  }

  @Get('project/stats')
  @RequirePermission('PROJECT_MANAGEMENT_VIEW')
  async getProjectStats() {
    return this.resourceService.getProjectStats();
  }

  @Get("project/:id")
  @RequirePermission("PROJECT_MANAGEMENT_VIEW")
  async findProjectById(@Param("id") id: string) {
    return this.resourceService.findProjectById(id);
  }

  @Patch("project/:id")
  @RequirePermission("PROJECT_MANAGEMENT_MANAGE")
  async updateProject(@Param("id") id: string, @Body() updateProjectDto: Partial<UpdateProjectDto> & { allocatedResources?: CreateResourceAllocationDto[] }) {
    return this.resourceService.updateProject(id, updateProjectDto);
  }

  @Delete("project/:id")
  @RequirePermission("PROJECT_MANAGEMENT_MANAGE")
  async removeProject(@Param("id") id: string) {
    return this.resourceService.deleteProject(id);
  }

  @Get('project-analytics')
  async getProjectAnalytics() {
    return this.resourceService.getAnalytics();
  }
}