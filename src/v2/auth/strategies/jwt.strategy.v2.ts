import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import { UsersRepositoryV2 } from '../../users';
import { OrganizationRepositoryV2 } from '../../organization/organization.repository.v2';

/**
 * V2 JWT strategy
 */
@Injectable()
export class JwtStrategyV2 extends PassportStrategy(Strategy, 'jwt-v2') {
  constructor(
    readonly configService: ConfigService,
    private readonly usersRepository: UsersRepositoryV2,
    private readonly organizationRepository: OrganizationRepositoryV2,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET'),
    });
  }

  //eslint-disable-next-line @typescript-eslint/no-explicit-any
  async validate(payload: any) {
    const userId = payload?.sub;
    if (!userId) return null;
    const user = await this.usersRepository.findById(userId);
    if (!user) return null;

    if (user.organizationId) {
      const orgActive = await this.organizationRepository.isOrgActive(user.organizationId);
      if (!orgActive) {
        throw new UnauthorizedException('Your organization has been deactivated.');
      }
    }

    return {
      sub: (user._id as Types.ObjectId).toString(),
      workEmail: user.workEmail,
      role: user.role,
      organizationId: user.organizationId != null ? user.organizationId.toString() : null,
    };
  }
}
