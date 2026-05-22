import {
  Body,
  Controller,
  Delete,
  Get,
  Logger,
  Param,
  Patch,
  Post,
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

import { PermissionCheckServiceV2, PermissionServiceV2 } from '../services';
import {
  CreatedEntityResponseDtoV2,
  CreatePermissionDtoV2,
  PermissionDtoV2,
  UpdatePermissionDtoV2,
} from '../dto';
import { RequirePermissionV2 } from '../decorators';
import { PermissionGuardV2 } from '../guards';
import { AuthenticatedRequest, JwtAuthGuardV2 } from '../../common';
import { PermissionCode } from '../enums';

/** RBAC Permission endpoints */
@ApiTags('RBAC V2 - Permissions')
@ApiBearerAuth('access-token')
@Controller('v2/permission')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
export class PermissionControllerV2 {
  private readonly logger = new Logger(PermissionControllerV2.name);

  constructor(
    private readonly permissionService: PermissionServiceV2,
    private readonly permissionCheckService: PermissionCheckServiceV2,
  ) {}

  /** Get permission tree */
  @Get('tree')
  @RequirePermissionV2(PermissionCode.ACCESS_RIGHT_VIEW)
  @ApiOperation({ summary: 'Get full permission tree (hierarchical)' })
  @ApiQuery({
    name: 'modulesOnly',
    required: false,
    type: Boolean,
    description:
      'If true, returns only MODULE and SUBMODULE nodes (no ACTION nodes). Defaults to false.',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns hierarchical permission tree',
  })
  async getTree(
    @Query('modulesOnly') modulesOnly?: string,
    @Req() req?: AuthenticatedRequest,
  ): Promise<{ tree: PermissionDtoV2[]; totalCount: number }> {
    const organizationId = req?.user?.organizationId ?? null;
    const userId = req?.user?.sub ?? null;
    const modulesOnlyTrue = modulesOnly === 'true';

    const isSuperAdmin = userId
      ? await this.permissionCheckService.isSuperAdminRole(userId)
      : false;

    this.logger.debug(
      `[getTree] userId=${userId}, organizationId=${organizationId}, ` +
        `modulesOnly=${modulesOnlyTrue}, isSuperAdmin=${isSuperAdmin}`,
    );

    if (!isSuperAdmin && organizationId != null && organizationId !== '') {
      return this.permissionService.getTreeForOrganization(organizationId, modulesOnlyTrue);
    }
    return this.permissionService.getTree(modulesOnlyTrue);
  }

  // ==================== WRITE OPERATIONS ====================

  /** Create a new permission entity (module/submodule/action) */
  @Post('entity')
  //@RequirePermissionV2('ACCESS_RIGHT_MANAGE')
  @ApiOperation({
    summary: 'Create a new permission entity (module/submodule/action)',
  })
  @ApiBody({ type: CreatePermissionDtoV2 })
  @ApiResponse({
    status: 201,
    description: 'Entity created with optional default actions',
    type: CreatedEntityResponseDtoV2,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid input or code already exists',
  })
  @ApiResponse({ status: 404, description: 'Parent not found' })
  async createEntity(@Body() dto: CreatePermissionDtoV2): Promise<CreatedEntityResponseDtoV2> {
    const result = await this.permissionService.createEntity(
      dto.name,
      dto.parentId,
      dto.entityType,
      dto.createDefaultActions ?? true,
    );
    this.permissionCheckService.clearCache();
    return result;
  }

  /** Update a permission name */
  @Patch(':id')
  @RequirePermissionV2(PermissionCode.ACCESS_RIGHT_MANAGE)
  @ApiOperation({ summary: 'Update permission name' })
  @ApiParam({ name: 'id', description: 'Permission ID' })
  @ApiBody({ type: UpdatePermissionDtoV2 })
  @ApiResponse({
    status: 200,
    description: 'Permission updated',
    type: PermissionDtoV2,
  })
  @ApiResponse({ status: 404, description: 'Permission not found' })
  async updatePermission(
    @Param('id') id: string,
    @Body() dto: UpdatePermissionDtoV2,
  ): Promise<PermissionDtoV2> {
    const result = await this.permissionService.updatePermission(id, dto.name);
    this.permissionCheckService.clearCache();
    return result;
  }

  /** Delete a permission and all its descendants */
  @Delete(':id')
  @RequirePermissionV2(PermissionCode.ACCESS_RIGHT_MANAGE)
  @ApiOperation({ summary: 'Delete permission and all descendants' })
  @ApiParam({ name: 'id', description: 'Permission ID' })
  @ApiResponse({
    status: 200,
    description: 'Permission deleted',
  })
  @ApiResponse({ status: 404, description: 'Permission not found' })
  async deletePermission(@Param('id') id: string): Promise<{ deleted: boolean; count: number }> {
    const result = await this.permissionService.deletePermission(id);
    this.permissionCheckService.clearCache();
    return result;
  }
}
