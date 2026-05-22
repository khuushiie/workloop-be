import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { AuthControllerV2 } from './auth.controller.v2';
import { AuthServiceV2 } from './auth.service.v2';
import { AuthRepositoryV2 } from './auth.repository.v2';
import { UsersModuleV2 } from '../users';
import { MasterConfigModuleV2 } from '../master-config/master-config.module.v2';
import { FilesModuleV2 } from '../files/files.module.v2';
import { JwtStrategyV2 } from './strategies';
import { EmailModuleV2 } from '../email';
import { OrganizationModuleV2 } from '../organization/organization.module.v2';

/**
 * V2 Auth Module
 * Provides authentication functionality for v2 API
 * Includes Controller, Service, and Repository layers
 */
@Module({
  imports: [
    PassportModule,

    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: configService.get<string>('JWT_EXPIRES_IN') || '7d',
        },
      }),
    }),

    UsersModuleV2,
    MasterConfigModuleV2,
    FilesModuleV2,
    EmailModuleV2,
    OrganizationModuleV2,
  ],
  controllers: [AuthControllerV2],
  providers: [AuthServiceV2, AuthRepositoryV2, JwtStrategyV2],
  exports: [AuthServiceV2, AuthRepositoryV2],
})
export class AuthModuleV2 {}
