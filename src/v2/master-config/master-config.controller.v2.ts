import {
  Body,
  Controller,
  Delete,
  Get,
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
import { IAuthenticatedRequest, JwtAuthGuardV2, PermissionCodeV2 } from '../common';
import { PermissionGuardV2 } from '../rbac/guards/permission.guard.v2';
import { RequirePermissionV2 } from '../rbac/decorators/require-permission.decorator.v2';
import { MasterConfigServiceV2 } from './master-config.service.v2';
import { CreateMasterConfigDtoV2, UpdateMasterConfigDtoV2 } from './dto';

@ApiTags('Master Config V2')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
@Controller('v2/master-config')
export class MasterConfigControllerV2 {
  constructor(private readonly masterConfigService: MasterConfigServiceV2) {}

  @Get('category-codes')
  @ApiOperation({
    summary: 'Get all category codes',
    description:
      "Returns distinct category codes with category names for the authenticated user's organization.",
  })
  @ApiResponse({
    status: 200,
    description: 'List of { categoryCode, categoryName }',
  })
  getAllCategoryCodes(
    @Req() req: IAuthenticatedRequest,
  ): Promise<{ categoryCode: string; categoryName: string }[]> {
    return this.masterConfigService.getAllCategoryCodes(req.user?.organizationId ?? undefined);
  }

  @Get('grouped-by-category')
  @RequirePermissionV2(PermissionCodeV2.MASTER_CONFIG_VIEW)
  @ApiOperation({
    summary: 'Get all configs grouped by category',
    description: 'Returns master configs organized by category (admin).',
  })
  @ApiResponse({ status: 200, description: 'Grouped categories with filters' })
  getGroupedByCategory(
    @Req() req: IAuthenticatedRequest,
  ): Promise<{ categoryCode: string; categoryName: string; filters: unknown[] }[]> {
    return this.masterConfigService.getGroupedByCategory(req.user?.organizationId ?? undefined);
  }

  @Get('all')
  @RequirePermissionV2(PermissionCodeV2.MASTER_CONFIG_VIEW)
  @ApiOperation({
    summary: 'Get all configs with pagination',
    description: 'Returns paginated list of master configs (admin).',
  })
  @ApiQuery({ name: 'skip', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({
    status: 200,
    description: 'Paginated list with data and pagination',
  })
  getAllWithPagination(
    @Req() req: IAuthenticatedRequest,
    @Query('skip') skip?: string,
    @Query('limit') limit?: string,
  ): Promise<unknown> {
    const skipNum = skip ? parseInt(skip, 10) : undefined;
    const limitNum = limit ? parseInt(limit, 10) : undefined;
    return this.masterConfigService.getAllWithPagination(
      req.user?.organizationId ?? undefined,
      skipNum,
      limitNum,
    );
  }

  @Get('by-category/:categoryCode')
  @ApiOperation({
    summary: 'Get configs by category code',
    description: 'Returns configs for a category, with optional pagination.',
  })
  @ApiParam({ name: 'categoryCode', example: 'department' })
  @ApiQuery({ name: 'skip', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({
    name: 'organizationId',
    required: false,
    description: 'Filter by organization ID (SuperAdmin can scope to a specific org)',
  })
  @ApiResponse({ status: 200, description: 'List or paginated list' })
  findByCategoryCode(
    @Req() req: IAuthenticatedRequest,
    @Param('categoryCode') categoryCode: string,
    @Query('skip') skip?: string,
    @Query('limit') limit?: string,
    @Query('organizationId') queryOrgId?: string,
  ): Promise<unknown> {
    const organizationId = queryOrgId || req.user?.organizationId || undefined;
    const skipNum = skip ? parseInt(skip, 10) : undefined;
    const limitNum = limit ? parseInt(limit, 10) : undefined;
    return this.masterConfigService.findByCategoryCodePaginated(
      categoryCode,
      organizationId,
      skipNum,
      limitNum,
    );
  }

  @Get('active/:categoryCode')
  @ApiOperation({
    summary: 'Get active filter codes by category',
    description: 'Returns array of active filterCode values for the category.',
  })
  @ApiParam({ name: 'categoryCode', example: 'department' })
  @ApiResponse({ status: 200, description: 'Array of filter codes (strings)' })
  getActiveCodes(
    @Req() req: IAuthenticatedRequest,
    @Param('categoryCode') categoryCode: string,
  ): Promise<string[]> {
    return this.masterConfigService.getActiveCodes(
      categoryCode,
      req.user?.organizationId ?? undefined,
    );
  }

  @Get('options/:categoryCode')
  @ApiOperation({
    summary: 'Get active options by category',
    description: 'Returns { code, label } options for dropdowns.',
  })
  @ApiParam({ name: 'categoryCode', example: 'department' })
  @ApiResponse({ status: 200, description: 'Array of { code, label }' })
  getActiveOptions(
    @Req() req: IAuthenticatedRequest,
    @Param('categoryCode') categoryCode: string,
  ): Promise<Array<{ code: string; label: string }>> {
    return this.masterConfigService.getActiveOptions(
      categoryCode,
      req.user?.organizationId ?? undefined,
    );
  }

  @Post()
  @RequirePermissionV2(PermissionCodeV2.MASTER_CONFIG_MANAGE)
  @ApiOperation({ summary: 'Create a master config item' })
  @ApiResponse({ status: 201, description: 'Master config created' })
  @ApiResponse({
    status: 400,
    description: 'Duplicate displayName in category',
  })
  create(
    @Req() req: IAuthenticatedRequest,
    @Body() dto: CreateMasterConfigDtoV2,
  ): Promise<unknown> {
    return this.masterConfigService.create(dto, req.user?.organizationId ?? undefined);
  }

  @Get()
  @ApiOperation({
    summary: 'Get all configs',
    description:
      "Returns all master configs for the authenticated user's organization (no pagination).",
  })
  @ApiResponse({ status: 200, description: 'List of master configs' })
  findAll(@Req() req: IAuthenticatedRequest): Promise<unknown[]> {
    return this.masterConfigService.findAll(req.user?.organizationId ?? undefined);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one config by ID' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId' })
  @ApiResponse({ status: 200, description: 'Master config document' })
  @ApiResponse({ status: 404, description: 'Not found' })
  findOne(@Param('id') id: string, @Req() req: IAuthenticatedRequest): Promise<unknown> {
    return this.masterConfigService.findOne(id, req.user?.organizationId);
  }

  @Patch(':id')
  @RequirePermissionV2(PermissionCodeV2.MASTER_CONFIG_MANAGE)
  @ApiOperation({ summary: 'Update a master config item' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId' })
  @ApiResponse({ status: 200, description: 'Updated master config' })
  @ApiResponse({
    status: 400,
    description: 'Duplicate displayName in category',
  })
  @ApiResponse({ status: 404, description: 'Not found' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateMasterConfigDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<unknown> {
    return this.masterConfigService.update(id, dto, req.user?.organizationId);
  }

  @Delete(':id')
  @RequirePermissionV2(PermissionCodeV2.MASTER_CONFIG_MANAGE)
  @ApiOperation({ summary: 'Delete a master config item' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId' })
  @ApiResponse({ status: 200, description: 'Deleted master config' })
  @ApiResponse({ status: 404, description: 'Not found' })
  remove(@Param('id') id: string, @Req() req: IAuthenticatedRequest): Promise<unknown> {
    return this.masterConfigService.remove(id, req.user?.organizationId);
  }
}
