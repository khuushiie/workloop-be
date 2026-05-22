#!/usr/bin/env ts-node

import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { getModelToken } from "@nestjs/mongoose";
import { User } from "../users/schemas/user.schema";
import { UserPermissionSetService } from "../rbac/services/user-permission-set.service";
import { PermissionService } from "../rbac/services/permission.service";
import { UserRole } from "src/common/enum/user-role.enum";

async function bootstrap() {
  const args = process.argv.slice(2);
  const userId = args[0];

  if (!userId) {
    console.error("Usage: ts-node promote-super-admin.ts <userId>");
    process.exit(1);
  }

  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const userModel = app.get(getModelToken(User.name)) as any;
    const upsService = app.get(UserPermissionSetService);
    const permissionService = app.get(PermissionService);

    const res = await userModel.updateOne(
      { _id: userId },
      { $set: { role: UserRole.SUPER_ADMIN } },
    );
    if (!res.matchedCount) {
      console.error(`❌ User ${userId} not found`);
      process.exitCode = 1;
      return;
    }

    await upsService.upsertBasePermissions(userId, []);
    await upsService.clearExtras(userId);
    permissionService.invalidate(userId);

    console.log(`✅ Promoted user ${userId} to super-admin`);
  } catch (error: any) {
    console.error("❌ Failed to promote super-admin:", error?.message || error);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

bootstrap();
