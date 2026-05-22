import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { PERMISSION_KEY } from "../decorators/require-permission.decorator";
import { PermissionService } from "../services/permission.service";

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private permissionService: PermissionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const meta = this.reflector.getAllAndOverride<string | string[]>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!meta) return true;
    const required = Array.isArray(meta) ? meta : [meta];

    const req = context.switchToHttp().getRequest();
    if (req.user?.isSuperAdmin) return true;
    const userId: string | undefined =
      req.user?.id || req.user?._id || req.user?.sub;
    if (!userId) return false;
    for (const code of required) {
      if (await this.permissionService.hasPermission(userId, code)) {
        return true;
      }
      if (code.endsWith("_VIEW")) {
        const manageCode = code.replace("_VIEW", "_MANAGE");
        if (await this.permissionService.hasPermission(userId, manageCode)) {
          return true;
        }
      }
    }
    return false;
  }
}
