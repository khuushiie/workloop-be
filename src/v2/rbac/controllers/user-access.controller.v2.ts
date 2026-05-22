import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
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
import { UserAccessServiceV2 } from '../services';
import {
  AdditionalPermissionsDtoV2,
  AssignRoleDtoV2,
  AssignRoleResponseDtoV2,
  BulkAssignRoleDtoV2,
  EffectivePermissionsResponseDtoV2,
  UpdateUserPermissionsDtoV2,
  UserAccessPaginatedResponseDtoV2,
  UserRoleInfoDtoV2,
} from '../dto';
import { RequirePermissionV2 } from '../decorators';
import { PermissionGuardV2 } from '../guards';
import { AuthenticatedRequest, JwtAuthGuardV2 } from '../../common';
import { PermissionCode } from '../enums';

/** RBAC User access management endpoints */
@ApiTags('RBAC V2 - User Access')
@ApiBearerAuth('access-token')
@Controller('v2/user-access')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
export class UserAccessControllerV2 {
  constructor(private readonly userAccessService: UserAccessServiceV2) {}

  /** Get paginated users with role info */
  @Get('users')
  @RequirePermissionV2(PermissionCode.ACCESS_RIGHT_VIEW)
  @ApiOperation({
    summary: 'Paginated list of users with role, department and manager info',
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 10 })
  @ApiQuery({
    name: 'search',
    required: false,
    type: String,
    description: 'Search by name, employee ID or work email',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns paginated users with role info',
    type: UserAccessPaginatedResponseDtoV2,
  })
  async getUsers(
    @Req() req: AuthenticatedRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
  ): Promise<UserAccessPaginatedResponseDtoV2> {
    const pageNum = Math.max(1, parseInt(page ?? '1', 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? '10', 10) || 10));
    const organizationId = req.user?.organizationId ?? undefined;
    return this.userAccessService.getUsersWithRoles(pageNum, limitNum, search, organizationId);
  }

  /** Get user's assigned role */
  @Get(':userId/role')
  @RequirePermissionV2(PermissionCode.ACCESS_RIGHT_VIEW)
  @ApiOperation({ summary: 'Get user assigned role' })
  @ApiParam({ name: 'userId', description: 'User ID' })
  @ApiResponse({
    status: 200,
    description: 'Returns user role info',
    type: UserRoleInfoDtoV2,
  })
  async getUserRole(@Param('userId') userId: string): Promise<UserRoleInfoDtoV2> {
    return this.userAccessService.getUserRole(userId);
  }

  /** Assign role to user */
  @Post(':userId/role')
  //@RequirePermissionV2('ACCESS_RIGHT_MANAGE')
  @ApiOperation({ summary: 'Assign role to user' })
  @ApiParam({ name: 'userId', description: 'User ID' })
  @ApiBody({ type: AssignRoleDtoV2 })
  @ApiResponse({
    status: 200,
    description: 'Role assigned',
    type: AssignRoleResponseDtoV2,
  })
  @ApiResponse({ status: 404, description: 'Role not found' })
  async assignRole(
    @Param('userId') userId: string,
    @Body() dto: AssignRoleDtoV2,
  ): Promise<AssignRoleResponseDtoV2> {
    return this.userAccessService.assignRole(userId, dto.roleId);
  }

  @Post('bulk-assign-role')
  @RequirePermissionV2(PermissionCode.ACCESS_RIGHT_MANAGE)
  @ApiOperation({ summary: 'Assign role to multiple users' })
  @ApiBody({ type: BulkAssignRoleDtoV2 })
  @ApiResponse({
    status: 200,
    description: 'Role assigned',
    type: [AssignRoleResponseDtoV2], // Updated to array type
  })
  @ApiResponse({ status: 404, description: 'Role not found' })
  async bulkAssign(@Body() dto: BulkAssignRoleDtoV2): Promise<AssignRoleResponseDtoV2[]> {
    return this.userAccessService.assignRoleToMultipleUsers(dto.roleId, dto.userIds);
  }

  /** Get user's additional permissions */
  @Get(':userId/additional-permissions')
  @RequirePermissionV2(PermissionCode.ACCESS_RIGHT_VIEW)
  @ApiOperation({
    summary: 'Get user additional permissions and role permissions',
  })
  @ApiParam({ name: 'userId', description: 'User ID' })
  @ApiResponse({
    status: 200,
    description: 'Returns permissions',
    type: AdditionalPermissionsDtoV2,
  })
  async getAdditionalPermissions(
    @Param('userId') userId: string,
  ): Promise<AdditionalPermissionsDtoV2> {
    return this.userAccessService.getRoleAndUserPermissions(userId);
  }

  /** Update user's additional permissions */
  @Post(':userId/additional-permissions')
  @RequirePermissionV2(PermissionCode.ACCESS_RIGHT_MANAGE)
  @ApiOperation({ summary: 'Add/remove additional permissions for user' })
  @ApiParam({ name: 'userId', description: 'User ID' })
  @ApiBody({ type: UpdateUserPermissionsDtoV2 })
  @ApiResponse({
    status: 200,
    description: 'Permissions updated',
    type: AdditionalPermissionsDtoV2,
  })
  async updateAdditionalPermissions(
    @Param('userId') userId: string,
    @Body() dto: UpdateUserPermissionsDtoV2,
  ): Promise<AdditionalPermissionsDtoV2> {
    return this.userAccessService.setRoleAndUserPermissions(userId, dto.add, dto.remove);
  }

  /** Clear all additional permissions */
  @Delete(':userId/additional-permissions')
  @RequirePermissionV2(PermissionCode.ACCESS_RIGHT_MANAGE)
  @ApiOperation({ summary: 'Clear all additional permissions for user' })
  @ApiParam({ name: 'userId', description: 'User ID' })
  @ApiResponse({ status: 200, description: 'Permissions cleared' })
  async clearAdditionalPermissions(
    @Param('userId') userId: string,
  ): Promise<{ userId: string; cleared: boolean }> {
    return this.userAccessService.clearUserAdditionalPermissions(userId);
  }

  /** Get current user's effective permissions */
  @Get('effective-permissions')
  @ApiOperation({
    summary: 'Get current user effective permissions with hierarchy',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns effective permissions for the authenticated user',
    type: EffectivePermissionsResponseDtoV2,
  })
  async getEffectivePermissions(
    @Req() req: AuthenticatedRequest,
  ): Promise<EffectivePermissionsResponseDtoV2> {
    const userId = req.user?.sub;

    if (!userId) {
      throw new ForbiddenException('User ID not found in token');
    }

    return this.userAccessService.getEffectivePermissions(userId);
  }
}
