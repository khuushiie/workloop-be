import { Injectable, ExecutionContext } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";

@Injectable()
export class JwtAuthGuard extends AuthGuard("jwt-v2") {
  canActivate(context: ExecutionContext) {
    return super.canActivate(context);
  }
}
