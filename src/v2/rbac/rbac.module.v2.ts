import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import {
  PermissionSchemaV2,
  PermissionV2,
  RoleSchemaV2,
  RoleV2,
  UserPermissionSchemaV2,
  UserPermissionV2,
} from './schemas';

import {
  PermissionRepositoryV2,
  RoleRepositoryV2,
  UserPermissionRepositoryV2,
} from './repositories';

import {
  PermissionCheckServiceV2,
  PermissionServiceV2,
  RoleServiceV2,
  UserAccessServiceV2,
} from './services';

import { PermissionControllerV2, RoleControllerV2, UserAccessControllerV2 } from './controllers';

import { PermissionGuardV2 } from './guards';
import { UsersModuleV2 } from '../users/users.module.v2';
import { OrganizationModuleV2 } from '../organization/organization.module.v2';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: PermissionV2.name, schema: PermissionSchemaV2 },
      { name: RoleV2.name, schema: RoleSchemaV2 },
      { name: UserPermissionV2.name, schema: UserPermissionSchemaV2 },
    ]),
    forwardRef(() => UsersModuleV2),
    forwardRef(() => OrganizationModuleV2),
  ],
  controllers: [RoleControllerV2, PermissionControllerV2, UserAccessControllerV2],
  providers: [
    PermissionRepositoryV2,
    RoleRepositoryV2,
    UserPermissionRepositoryV2,
    PermissionServiceV2,
    PermissionCheckServiceV2,
    RoleServiceV2,
    UserAccessServiceV2,
    PermissionGuardV2,
  ],
  exports: [
    MongooseModule,
    PermissionRepositoryV2,
    RoleRepositoryV2,
    UserPermissionRepositoryV2,
    PermissionServiceV2,
    PermissionCheckServiceV2,
    RoleServiceV2,
    UserAccessServiceV2,
    PermissionGuardV2,
  ],
})
export class RbacModuleV2 {}
