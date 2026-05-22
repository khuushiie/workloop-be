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
import { OrganizationServiceV2 } from './organization.service.v2';
import {
  CreateOrganizationDtoV2,
  OrganizationExcelQueryDtoV2,
  OrganizationFilterListResponseDtoV2,
  OrganizationFilterQueryDtoV2,
  OrganizationListResponseDtoV2,
  OrganizationPocListResponseDtoV2,
  OrganizationStatsResponseDtoV2,
  RequestUsersDtoV2,
  UpdateOrganizationDtoV2,
  UpdateWeekOffConfigDtoV2,
} from './dto';
import { IAuthenticatedRequest, JwtAuthGuardV2, PermissionCodeV2 } from '../common';
import { PermissionGuardV2 } from '../rbac/guards/permission.guard.v2';
import { RequirePermissionV2 } from '../rbac/decorators/require-permission.decorator.v2';
import { Types } from 'mongoose';

@ApiTags('Organization V2 (Multi-Tenant)')
@Controller('v2/organization')
export class OrganizationControllerV2 {
  constructor(private readonly organizationService: OrganizationServiceV2) {}

  @Get()
  @UseGuards(JwtAuthGuardV2)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'List organizations with filter and pagination' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Paginated list of organizations',
    type: OrganizationListResponseDtoV2,
  })
  async findAll(@Query() query: OrganizationFilterQueryDtoV2) {
    return this.organizationService.findAll(query);
  }

  @Get('stats')
  @UseGuards(JwtAuthGuardV2)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Organization stats (active and total) - boilerplate',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Active and total organization counts',
    type: OrganizationStatsResponseDtoV2,
  })
  async getStats() {
    return this.organizationService.getStats();
  }

  @Get('filter')
  @UseGuards(JwtAuthGuardV2)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'List all organizations (id and name only) for filter/dropdown, no pagination',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: OrganizationFilterListResponseDtoV2,
  })
  async getFilterList() {
    const data = await this.organizationService.getFilterList();
    return { data };
  }

  @Get('poc')
  @UseGuards(JwtAuthGuardV2)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'List POC items (id, name, email, phone) for dropdowns',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: OrganizationPocListResponseDtoV2,
  })
  async getPocList() {
    const data = await this.organizationService.getPocList();
    return { data };
  }

  @Get('download')
  @UseGuards(JwtAuthGuardV2)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Download organizations table as Excel' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Excel file',
  })
  async downloadExcel(@Res() res: Response, @Query() query: OrganizationExcelQueryDtoV2) {
    const buffer = await this.organizationService.downloadExcel(query);
    const dateStamp = new Date().toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    });
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="Organizations_${dateStamp}.xlsx"`,
      'Content-Length': buffer.length,
    });
    res.send(buffer);
  }

  @Get('by-code/:code')
  @ApiOperation({
    summary:
      'Get organization by code (3–4 char code). Returns details without permissions. Public - no auth required. Used for login subdomain lookup.',
    security: [],
  })
  @ApiParam({ name: 'code', description: 'Organization code (3–4 characters)' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Organization details (name, logo, tagline, etc.)',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Organization not found',
  })
  async findByCode(@Param('code') code: string) {
    return this.organizationService.findByCode(code);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuardV2)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Get organization by ID' })
  @ApiParam({ name: 'id', description: 'Organization ID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Organization details' })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Organization not found',
  })
  async findById(@Param('id') id: string) {
    return this.organizationService.findById(id);
  }

  @Get(':id/org-details')
  @UseGuards(JwtAuthGuardV2)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Get organization details: next employee ID, user count, org name, org image',
  })
  @ApiParam({ name: 'id', description: 'Organization ID' })
  @ApiResponse({
    status: 200,
    description: 'Organization details for onboarding/forms',
  })
  @ApiResponse({ status: 404, description: 'Organization not found' })
  async getOrgDetails(@Param('id') id: string) {
    return this.organizationService.getOrgDetails(id);
  }

  @Get(':id/request-history')
  @UseGuards(JwtAuthGuardV2)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Get user request history for an organization' })
  @ApiParam({ name: 'id', description: 'Organization ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Paginated request history',
  })
  async getRequestHistory(
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const pageNum = Math.max(1, parseInt(page || '1', 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(limit || '10', 10) || 10));
    return this.organizationService.getRequestHistory(id, pageNum, limitNum);
  }

  @Post(':id/request-users')
  @UseGuards(JwtAuthGuardV2)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Request additional users for an organization' })
  @ApiParam({ name: 'id', description: 'Organization ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Request submitted successfully',
  })
  async requestMoreUsers(
    @Param('id') id: string,
    @Body() dto: RequestUsersDtoV2,
    @Req() req: IAuthenticatedRequest,
  ) {
    const requestedBy = req.user?.sub;
    if (!requestedBy || !Types.ObjectId.isValid(requestedBy)) {
      throw new BadRequestException(
        'Valid user ID is required from authenticated request to submit user request',
      );
    }
    return this.organizationService.requestMoreUsers(id, dto, requestedBy);
  }

  @Post()
  @UseGuards(JwtAuthGuardV2)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Create organization (first step; permissions in separate flow)',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Organization created',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation or duplicate email',
  })
  async create(@Body() dto: CreateOrganizationDtoV2, @Req() req: IAuthenticatedRequest) {
    const createdBy = req.user?.sub;
    if (!createdBy || !Types.ObjectId.isValid(createdBy)) {
      throw new BadRequestException(
        'Valid user ID is required from authenticated request to create organization',
      );
    }
    return this.organizationService.create(dto, createdBy);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuardV2)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Update organization' })
  @ApiParam({ name: 'id', description: 'Organization ID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Updated organization' })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Organization not found',
  })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateOrganizationDtoV2,
    @Req() req: IAuthenticatedRequest,
  ) {
    const updatedBy = req.user?.sub;
    if (!updatedBy || !Types.ObjectId.isValid(updatedBy)) {
      throw new BadRequestException(
        'Valid user ID is required from authenticated request to update organization',
      );
    }
    return this.organizationService.update(id, dto, updatedBy);
  }

  @Get(':id/week-off-config')
  @UseGuards(JwtAuthGuardV2, PermissionGuardV2)
  @RequirePermissionV2(
    PermissionCodeV2.WEEK_OFF_CONFIG_VIEW,
    PermissionCodeV2.WEEK_OFF_CONFIG_MANAGE,
  )
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Get week-off config for an organization' })
  @ApiParam({ name: 'id', description: 'Organization ID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Week-off configuration' })
  async getWeekOffConfig(@Param('id') id: string) {
    return this.organizationService.getWeekOffConfig(id);
  }

  @Patch(':id/week-off-config')
  @UseGuards(JwtAuthGuardV2, PermissionGuardV2)
  @RequirePermissionV2(PermissionCodeV2.WEEK_OFF_CONFIG_MANAGE)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Update week-off config for an organization' })
  @ApiParam({ name: 'id', description: 'Organization ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Week-off config updated',
  })
  async updateWeekOffConfig(
    @Param('id') id: string,
    @Body() dto: UpdateWeekOffConfigDtoV2,
    @Req() req: IAuthenticatedRequest,
  ) {
    const changedBy = req.user?.sub;
    if (!changedBy || !Types.ObjectId.isValid(changedBy)) {
      throw new BadRequestException(
        'Valid user ID is required from authenticated request to update week-off config',
      );
    }
    return this.organizationService.updateWeekOffConfig(id, dto, changedBy);
  }

  @Get(':id/week-off-config/history')
  @UseGuards(JwtAuthGuardV2, PermissionGuardV2)
  @RequirePermissionV2(
    PermissionCodeV2.WEEK_OFF_CONFIG_VIEW,
    PermissionCodeV2.WEEK_OFF_CONFIG_MANAGE,
  )
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Get week-off config change history for an organization',
  })
  @ApiParam({ name: 'id', description: 'Organization ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Week-off config history',
  })
  async getWeekOffConfigHistory(@Param('id') id: string) {
    return this.organizationService.getWeekOffConfigHistory(id);
  }

  @Delete(':id/week-off-config/history/:historyId')
  @UseGuards(JwtAuthGuardV2, PermissionGuardV2)
  @RequirePermissionV2(PermissionCodeV2.WEEK_OFF_CONFIG_MANAGE)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Delete a week-off config history record' })
  @ApiParam({ name: 'id', description: 'Organization ID' })
  @ApiParam({ name: 'historyId', description: 'History record ID to delete' })
  @ApiResponse({ status: HttpStatus.OK, description: 'History record deleted' })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Record not found',
  })
  async deleteWeekOffConfigHistory(@Param('id') id: string, @Param('historyId') historyId: string) {
    return this.organizationService.deleteWeekOffConfigHistory(id, historyId);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuardV2)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Soft delete organization' })
  @ApiParam({ name: 'id', description: 'Organization ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Organization soft deleted',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Organization not found',
  })
  async remove(@Param('id') id: string) {
    return this.organizationService.remove(id);
  }
}
