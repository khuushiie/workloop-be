import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { Permission, PermissionSchema } from "./schemas/permission.schema";
import { Role, RoleSchema } from "./schemas/role.schema";
import {
  UserPermissionSet,
  UserPermissionSetSchema,
} from "./schemas/user-permission-set.schema";
import { PermissionTreeService } from "./services/permission-tree.service";
import { RolesController } from "./controllers/roles.controller";
import { PermissionsController } from "./controllers/permissions.controller";
import { RoleService } from "./services/role.service";
import { UserPermissionSetService } from "./services/user-permission-set.service";
import { UserAccessController } from "./controllers/user-access.controller";
import { PermissionService } from "./services/permission.service";
import { User, UserSchema } from "../users/schemas/user.schema";
import { RoleSyncService } from "./services/role-sync.service";
import { PermissionGuard } from "./guards/permission.guard";
import { PermissionHierarchyService } from "./services/permission-hierarchy.service";
import { UserAccessService } from "./services/user-access.service";
import { PermissionMapService } from "./services/permission-map.service";
import { HierarchyValidationService } from "./services/hierarchy-validation.service";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Permission.name, schema: PermissionSchema },
      { name: Role.name, schema: RoleSchema },
      { name: UserPermissionSet.name, schema: UserPermissionSetSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  controllers: [PermissionsController, RolesController, UserAccessController],
  providers: [
    PermissionTreeService,
    RoleService,
    UserPermissionSetService,
    PermissionService,
    RoleSyncService,
    PermissionGuard,
    PermissionHierarchyService,
    UserAccessService,
    PermissionMapService,
    HierarchyValidationService,
  ],
  exports: [
    PermissionTreeService,
    RoleService,
    UserPermissionSetService,
    PermissionService,
    RoleSyncService,
    PermissionGuard,
    PermissionHierarchyService,
    UserAccessService,
    PermissionMapService,
    HierarchyValidationService,
  ],
})
export class RbacModule {}
