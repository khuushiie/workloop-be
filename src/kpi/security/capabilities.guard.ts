import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

@Injectable()
export class CapabilitiesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(
      "capabilities",
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) return true;
    const req = context.switchToHttp().getRequest();
    const user = req.user || {};
    const caps: string[] = user.capabilities || [];
    // Allow admins by role OR users with required capabilities
    if (user.isSuperAdmin || user.role === "Admin") return true;
    return required.every((c) => caps.includes(c));
  }
}
