import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * V2 JWT auth guard - uses the 'jwt-v2' passport strategy.
 */
@Injectable()
export class JwtAuthGuardV2 extends AuthGuard('jwt-v2') {}
