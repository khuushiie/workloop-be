#!/usr/bin/env ts-node

import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { getModelToken } from "@nestjs/mongoose";
import { Permission } from "../rbac/schemas/permission.schema";
import { User } from "../users/schemas/user.schema";
import { UserPermissionSetService } from "../rbac/services/user-permission-set.service";
import { PermissionService } from "../rbac/services/permission.service";

async function bootstrap() {
  const args = process.argv.slice(2);
  const userIdentifier = args[0]; // Can be userId, email, or username

  if (!userIdentifier) {
    console.error(
      "Usage: ts-node grant-user-full-access.ts <userId|email|username>",
    );
    process.exit(1);
  }

  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const userModel = app.get(getModelToken(User.name)) as any;
    const permissionModel = app.get(getModelToken(Permission.name)) as any;
    const upsService = app.get(UserPermissionSetService);
    const permissionService = app.get(PermissionService);

    // Find user by ID, email, or username
    let user;
    if (userIdentifier.includes("@")) {
      // Looks like an email
      user = await userModel.findOne({ email: userIdentifier }).lean();
    } else if (
      userIdentifier.length === 24 &&
      /^[0-9a-fA-F]{24}$/.test(userIdentifier)
    ) {
      // Looks like a MongoDB ObjectId
      user = await userModel.findById(userIdentifier).lean();
    } else {
      // Assume it's a username
      user = await userModel.findOne({ username: userIdentifier }).lean();
    }

    if (!user) {
      console.error(`❌ User not found: ${userIdentifier}`);
      console.error("   Try with userId, email, or username");
      process.exitCode = 1;
      return;
    }

    const userId = String(user._id);
    console.log(
      `📋 Found user: ${user.username || user.workEmail} (${userId})`,
    );

    const actions = await permissionModel
      .find({ type: "ACTION" })
      .select({ _id: 1 })
      .lean();

    const actionIds = actions.map((a: any) => String(a._id));

    if (actionIds.length === 0) {
      console.error(
        "❌ No permissions found in database. Please run 'npm run rbac:permissions' first.",
      );
      process.exitCode = 1;
      return;
    }

    await upsService.upsertBasePermissions(userId, actionIds);
    permissionService.invalidate(userId);

    console.log(
      `✅ Granted ${actionIds.length} action permissions to user ${
        user.username || user.workEmail
      }`,
    );
    console.log(`   User ID: ${userId}`);
    console.log(
      `   Note: You may need to refresh your browser or log out and log back in.`,
    );
  } catch (error: any) {
    console.error("❌ Failed to grant permissions:", error?.message || error);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

bootstrap();
