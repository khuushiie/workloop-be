import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { PermissionCheckServiceV2, RoleListResponseV2, RoleServiceV2 } from '../services';
import { AuthenticatedRequest, JwtAuthGuardV2 } from '../../common';
import { CreateRoleDtoV2, RoleQueryDtoV2, RoleResponseDtoV2, UpdateRoleDtoV2 } from '../dto';
import { RequirePermissionV2 } from '../decorators';
import { PermissionGuardV2 } from '../guards';
import { PermissionCode } from '../enums';

/** RBAC Role management endpoints */
@ApiTags('RBAC V2 - Roles')
@ApiBearerAuth('access-token')
@Controller('v2/roles')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
export class RoleControllerV2 {
  constructor(
    private readonly roleService: RoleServiceV2,
    private readonly permissionCheckService: PermissionCheckServiceV2,
  ) {}

  /** List roles - returns paginated if page/limit provided, otherwise returns all (for dropdown) */
  @Get()
  @RequirePermissionV2(PermissionCode.ACCESS_RIGHT_VIEW)
  @ApiOperation({
    summary: 'List roles - paginated with filters OR all roles for dropdown',
    description:
      'If page/limit provided: returns paginated response with filters. If no pagination: returns simple array for dropdown use.',
  })
  @ApiQuery({
    name: 'active',
    required: false,
    description: 'Filter by active status (default: true)',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    description: 'Page number (enables pagination mode)',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Items per page (enables pagination mode)',
  })
  @ApiQuery({
    name: 'organizationId',
    required: false,
    description: 'Filter by organization ID (for access rights check)',
  })
  @ApiQuery({ name: 'search', required: false, description: 'Search by name' })
  @ApiResponse({
    status: 200,
    description: 'Returns roles list (paginated or simple array)',
  })
  async list(
    @Req() req: AuthenticatedRequest,
    @Query() query: RoleQueryDtoV2,
  ): Promise<RoleListResponseV2 | { id: string; name: string }[]> {
    const organizationId = query?.organizationId ?? req.user?.organizationId ?? undefined;
    if (!query.page && !query.limit && !query.search) {
      const activeOnly = query.active === undefined ? true : query.active === 'true';
      return this.roleService.findAllRoles(activeOnly, organizationId);
    }
    const userId = req.user?.sub;
    return this.roleService.list(userId ? userId.toString() : undefined, query, organizationId);
  }

  /** Get role by ID (org-scoped: only same org or global role) */
  @Get(':id')
  @RequirePermissionV2(PermissionCode.ACCESS_RIGHT_VIEW)
  @ApiOperation({ summary: 'Get role by ID' })
  @ApiParam({ name: 'id', description: 'Role ID' })
  @ApiResponse({
    status: 200,
    description: 'Returns role details',
    type: RoleResponseDtoV2,
  })
  @ApiResponse({ status: 404, description: 'Role not found' })
  async getById(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
  ): Promise<RoleResponseDtoV2> {
    const organizationId = req.user?.organizationId ?? undefined;
    return this.roleService.getById(id, organizationId);
  }

  /** Create new role (organizationId from body or current user) */
  @Post()
  // @RequirePermissionV2(PermissionCode.ACCESS_RIGHT_MANAGE)
  @ApiOperation({ summary: 'Create a new role' })
  @ApiBody({ type: CreateRoleDtoV2 })
  @ApiResponse({
    status: 201,
    description: 'Role created',
    type: RoleResponseDtoV2,
  })
  @ApiResponse({ status: 409, description: 'Role name already exists' })
  async create(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateRoleDtoV2,
  ): Promise<RoleResponseDtoV2> {
    const createdById = req.user?.sub;
    const organizationId = req.user?.organizationId ?? undefined;
    return this.roleService.create(
      dto,
      createdById ? createdById.toString() : undefined,
      organizationId,
    );
  }

  /** Update role (org-scoped) */
  @Put(':id')
  //@RequirePermissionV2('ACCESS_RIGHT_MANAGE')
  @ApiOperation({ summary: 'Update role' })
  @ApiParam({ name: 'id', description: 'Role ID' })
  @ApiBody({ type: UpdateRoleDtoV2 })
  @ApiResponse({
    status: 200,
    description: 'Role updated',
    type: RoleResponseDtoV2,
  })
  @ApiResponse({ status: 404, description: 'Role not found' })
  @ApiResponse({ status: 409, description: 'Role name already exists' })
  async update(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateRoleDtoV2,
  ): Promise<RoleResponseDtoV2> {
    const organizationId = req.user?.organizationId ?? undefined;
    const result = await this.roleService.update(id, dto, organizationId);
    if (dto.permissionIds) {
      await this.permissionCheckService.invalidateRole(id);
    }
    return result;
  }

  /** Delete role (org-scoped) */
  @Delete(':id')
  @RequirePermissionV2(PermissionCode.ACCESS_RIGHT_MANAGE)
  @ApiOperation({ summary: 'Delete role' })
  @ApiParam({ name: 'id', description: 'Role ID' })
  @ApiResponse({ status: 200, description: 'Role deleted' })
  @ApiResponse({ status: 400, description: 'Role is assigned to users' })
  @ApiResponse({ status: 404, description: 'Role not found' })
  async delete(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
  ): Promise<{ roleId: string; deleted: boolean }> {
    const organizationId = req.user?.organizationId ?? undefined;
    return this.roleService.delete(id, organizationId);
  }
}
