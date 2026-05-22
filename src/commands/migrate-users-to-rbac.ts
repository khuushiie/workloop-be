#!/usr/bin/env ts-node

import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { getModelToken } from "@nestjs/mongoose";
import { User } from "../users/schemas/user.schema";

type RoleString = "Admin" | "HR" | "Employee" | "Manager";

const ROLE_MAPPING: Record<string, RoleString> = {
  admin: "Admin",
  "super-admin": "Admin",
  super_admin: "Admin",
  hr: "HR",
  human_resources: "HR",
  employee: "Employee",
  user: "Employee",
  staff: "Employee",
  manager: "Manager",
};

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);

  console.log("RBAC User Migration");
  console.log("====================\n");

  try {
    const userModel = app.get(getModelToken(User.name)) as any;
    const users: Array<{
      _id: string;
      role?: string;
      isSuperAdmin?: boolean;
    }> = await userModel.find().select({ role: 1, isSuperAdmin: 1 }).lean();

    let updated = 0;
    for (const user of users) {
      const normalized = (user.role || "").toLowerCase().trim();
      const targetRole: RoleString = ROLE_MAPPING[normalized] ?? "Employee";
      const shouldBeSuperAdmin =
        ["admin", "super-admin", "super_admin"].includes(normalized) ||
        Boolean(user.isSuperAdmin);

      const update: Record<string, any> = {};
      if (user.role !== targetRole) {
        update.role = targetRole;
      }
      if (user.isSuperAdmin !== shouldBeSuperAdmin) {
        update.isSuperAdmin = shouldBeSuperAdmin;
      }

      if (Object.keys(update).length > 0) {
        await userModel.updateOne({ _id: user._id }, { $set: update });
        updated += 1;
        console.log(
          `✔ Updated user ${user._id}: ${JSON.stringify(update, null, 2)}`,
        );
      }
    }

    console.log(`\n Migration completed. Users updated: ${updated}`);
  } catch (error: any) {
    console.error(" Migration failed:", error?.message || error);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

bootstrap();
