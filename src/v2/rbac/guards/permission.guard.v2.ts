import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionCheckServiceV2 } from '../services/permission-check.service.v2';
import { PERMISSIONS_KEY_V2 } from '../decorators/require-permission.decorator.v2';

@Injectable()
export class PermissionGuardV2 implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissionCheckService: PermissionCheckServiceV2,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Get required permissions from decorator
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY_V2, [
      context.getHandler(),
      context.getClass(),
    ]);

    // No permissions required = allow
    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Authentication required');
    }

    const userId = user.sub;
    if (!userId) {
      throw new ForbiddenException('Invalid user context');
    }

    // Admin role bypasses all permission checks
    if (await this.permissionCheckService.isSuperAdminRole(userId)) {
      return true;
    }

    // Check if user has any of the required permissions
    for (const permissionCode of requiredPermissions) {
      const hasPermission = await this.permissionCheckService.hasPermissionByCode(
        userId,
        permissionCode,
      );
      if (hasPermission) {
        return true;
      }
    }

    throw new ForbiddenException(`Missing required permission(s)`);
  }
}
