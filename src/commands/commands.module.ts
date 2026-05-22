import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { FeatureFlagsCommand } from "./feature-flags.command";
import { RbacPermissionsCommand } from "./rbac-permissions.command";
import {
  FeatureFlag,
  FeatureFlagSchema,
} from "../kpi/schemas/feature-flag.schema";
import {
  Permission,
  PermissionSchema,
} from "../rbac/schemas/permission.schema";
import { Role, RoleSchema } from "../rbac/schemas/role.schema";
import { RbacModule } from "../rbac/rbac.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: FeatureFlag.name, schema: FeatureFlagSchema },
      { name: Permission.name, schema: PermissionSchema },
      { name: Role.name, schema: RoleSchema },
    ]),
    RbacModule,
  ],
  providers: [FeatureFlagsCommand, RbacPermissionsCommand],
  exports: [FeatureFlagsCommand, RbacPermissionsCommand],
})
export class CommandsModule {}
