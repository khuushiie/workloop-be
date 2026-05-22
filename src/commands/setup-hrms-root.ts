#!/usr/bin/env ts-node

import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { getModelToken } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  Permission,
  PermissionDocument,
} from "../rbac/schemas/permission.schema";

async function setupHrmsRoot() {
  console.log("🚀 Setting up HRMS root directory...");
  console.log("=====================================\n");

  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const permissionModel = app.get<Model<PermissionDocument>>(
      getModelToken(Permission.name),
    );

    // Step 1: Check if HRMS root exists, create if not
    let hrmsRoot = await permissionModel
      .findOne({ code: "HRMS", type: "MODULE", parentId: null })
      .lean();

    if (hrmsRoot) {
      console.log("✅ HRMS root directory already exists!");
      console.log(`   ID: ${hrmsRoot._id}`);
      console.log(`   Code: ${hrmsRoot.code}`);
      console.log(`   Name: ${hrmsRoot.name}\n`);
    } else {
      // Find last module to determine order
      const lastItem = await permissionModel
        .findOne({ type: "MODULE", parentId: null })
        .sort({ order: -1 })
        .select({ order: 1 })
        .lean();
      const nextOrder = lastItem ? (lastItem.order ?? 0) + 1 : 0;

      const created = await permissionModel.create({
        code: "HRMS",
        name: "HRMS",
        type: "MODULE",
        parentId: null,
        order: nextOrder,
      });

      hrmsRoot = created.toObject();
      console.log("✅ HRMS root directory created successfully!");
      console.log(`   ID: ${hrmsRoot._id}`);
      console.log(`   Code: ${hrmsRoot.code}`);
      console.log(`   Name: ${hrmsRoot.name}\n`);
    }

    const hrmsRootId = String(hrmsRoot._id);

    // Step 2: Migrate all existing root-level modules under HRMS root
    const rootModules = await permissionModel
      .find({
        type: "MODULE",
        parentId: null,
        code: { $ne: "HRMS" },
      })
      .lean();

    if (rootModules.length === 0) {
      console.log(
        "✅ No modules to migrate. All modules are already under HRMS root.",
      );
      console.log(
        "\n🎉 Setup complete! All modules will be created under HRMS root.",
      );
      return;
    }

    console.log(
      `📦 Found ${rootModules.length} module(s) to migrate under HRMS root:\n`,
    );

    let migratedCount = 0;
    for (const module of rootModules) {
      console.log(`  - Migrating: ${module.name} (${module.code})`);

      await permissionModel.updateOne(
        { _id: module._id },
        { $set: { parentId: hrmsRootId } },
      );

      migratedCount++;
    }

    console.log(
      `\n✅ Successfully migrated ${migratedCount} module(s) under HRMS root.`,
    );
    console.log(
      "🎉 Setup complete! All modules are now organized under HRMS root directory.",
    );
    console.log(
      "   New modules created via UI will automatically be under HRMS root.",
    );
  } catch (error: any) {
    console.error("💥 Setup failed:", error?.message || error);
    process.exit(1);
  } finally {
    await app.close();
  }
}

// Run setup if this script is executed directly
if (require.main === module) {
  setupHrmsRoot()
    .then(() => {
      console.log("\n🏁 Setup script finished");
      process.exit(0);
    })
    .catch((error) => {
      console.error("💥 Setup script failed:", error);
      process.exit(1);
    });
}

export { setupHrmsRoot };
