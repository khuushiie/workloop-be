#!/usr/bin/env ts-node

import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { getModelToken } from "@nestjs/mongoose";
import { User } from "../users/schemas/user.schema";
import { Role } from "../rbac/schemas/role.schema";
import { PermissionTreeService } from "../rbac/services/permission-tree.service";
import { UserPermissionSetService } from "../rbac/services/user-permission-set.service";
import { PermissionService } from "../rbac/services/permission.service";
import fs from "fs";
import path from "path";

const FALLBACK_EMAILS: string[] = [];

function readEmailsFromFile(filePath: string): string[] {
  try {
    const resolved = path.resolve(process.cwd(), filePath);
    const contents = fs.readFileSync(resolved, "utf-8");
    return contents
      .split(/\r?\n|,/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch (error: any) {
    console.error(
      `❌ Failed to read emails from file: ${error?.message || error}`,
    );
    return [];
  }
}

async function bootstrap() {
  const args = process.argv.slice(2);
  const roleId = args.shift();
  if (!roleId) {
    console.error(
      "Usage: npm run rbac:assign-emails -- <roleId> email1 email2 ...",
    );
    console.error(
      "   or: npm run rbac:assign-emails -- <roleId> --file=emails.txt",
    );
    process.exit(1);
  }

  const fileArg = args.find((arg) => arg.startsWith("--file="));
  const fileEmails = fileArg ? readEmailsFromFile(fileArg.split("=")[1]) : [];
  const inlineEmails = args.filter((arg) => arg && !arg.startsWith("--file="));
  const dedupedEmails = Array.from(
    new Set(
      (inlineEmails.length || fileEmails.length ? [] : FALLBACK_EMAILS).concat(
        inlineEmails,
        fileEmails,
      ),
    ),
  ).filter(Boolean);

  if (!dedupedEmails.length) {
    console.error(
      "❌ No emails provided. Supply emails as CLI args, via --file=path, or update FALLBACK_EMAILS.",
    );
    process.exit(1);
  }

  const app = await NestFactory.createApplicationContext(AppModule);
  try {
    const userModel = app.get(getModelToken(User.name)) as any;
    const roleModel = app.get(getModelToken(Role.name)) as any;
    const treeService = app.get(PermissionTreeService);
    const upsService = app.get(UserPermissionSetService);
    const permissionService = app.get(PermissionService);

    const role = await roleModel.findById(roleId).lean();
    if (!role) {
      console.error(`❌ Role not found: ${roleId}`);
      process.exit(1);
    }

    const actionIds: string[] = role.permissionCodes?.length
      ? await treeService.resolveActionIdsByCodes(role.permissionCodes)
      : [];

    console.log(
      `Assigning role "${role.name}" (${roleId}) to ${dedupedEmails.length} user(s)...`,
    );

    let success = 0;
    const failures: { email: string; reason: string }[] = [];

    for (const email of dedupedEmails) {
      const user = await userModel
        .findOne({
          $or: [
            { email: email.toLowerCase() },
            { workEmail: email.toLowerCase() },
          ],
        })
        .lean();

      if (!user) {
        failures.push({ email, reason: "User not found" });
        console.warn(`⚠️  Skipped ${email}: user not found.`);
        continue;
      }

      const payload: Record<string, any> = { roleId: role._id };
      if (role.type) {
        payload.role = role.type;
      }

      await userModel.updateOne({ _id: user._id }, { $set: payload });

      if (actionIds.length) {
        await upsService.upsertBasePermissions(String(user._id), actionIds);
      } else {
        await upsService.upsertBasePermissions(String(user._id), []);
      }
      permissionService.invalidate(String(user._id));

      success += 1;
      console.log(`✅ Assigned ${email} (userId: ${user._id})`);
    }

    console.log("\nSummary");
    console.log("-------");
    console.log(`Role: ${role.name} (${roleId})`);
    console.log(`Users processed: ${dedupedEmails.length}`);
    console.log(`Successfully updated: ${success}`);
    if (failures.length) {
      console.log(`Failed: ${failures.length}`);
      failures.forEach((f) => console.log(`  • ${f.email}: ${f.reason}`));
    }
  } catch (error: any) {
    console.error("❌ Assignment failed:", error?.message || error);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

bootstrap();
