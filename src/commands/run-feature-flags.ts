#!/usr/bin/env ts-node

import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { FeatureFlagsCommand } from "./feature-flags.command";

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const featureFlagsCommand = app.get(FeatureFlagsCommand);

  const args = process.argv.slice(2);
  const command = args[0];
  const key = args[1];
  const value = args[2];
  const description = args[3];

  console.log("🚀 HRMS Feature Flags CLI");
  console.log("==========================\n");

  try {
    switch (command) {
      case "add":
        if (!key) {
          console.log(
            "❌ Usage: npm run feature-flags add <key> [enabled] [description]",
          );
          console.log(
            '   Example: npm run feature-flags add showKpis true "Show KPI components"',
          );
          process.exit(1);
        }
        const enabled = value === "true" || value === "1" || value === "yes";
        const name = args[2];
        await featureFlagsCommand.addFeatureFlag(
          key,
          name,
          enabled,
          description,
        );
        break;

      case "remove":
        if (!key) {
          console.log("❌ Usage: npm run feature-flags remove <key>");
          console.log("   Example: npm run feature-flags remove showKpis");
          process.exit(1);
        }
        await featureFlagsCommand.removeFeatureFlag(key);
        break;

      case "toggle":
        if (!key) {
          console.log("❌ Usage: npm run feature-flags toggle <key>");
          console.log("   Example: npm run feature-flags toggle showKpis");
          process.exit(1);
        }
        await featureFlagsCommand.toggleFeatureFlag(key);
        break;

      case "enable":
        if (!key) {
          console.log("❌ Usage: npm run feature-flags enable <key>");
          console.log("   Example: npm run feature-flags enable showKpis");
          process.exit(1);
        }
        await featureFlagsCommand.enableFeatureFlag(key);
        break;

      case "disable":
        if (!key) {
          console.log("❌ Usage: npm run feature-flags disable <key>");
          console.log("   Example: npm run feature-flags disable showKpis");
          process.exit(1);
        }
        await featureFlagsCommand.disableFeatureFlag(key);
        break;

      case "list":
        await featureFlagsCommand.listFeatureFlags();
        break;

      case "update-description":
        if (!key || !value) {
          console.log(
            "❌ Usage: npm run feature-flags update-description <key> <description>",
          );
          console.log(
            '   Example: npm run feature-flags update-description showKpis "Show KPI components in dashboard"',
          );
          process.exit(1);
        }
        await featureFlagsCommand.updateFeatureFlagDescription(key, value);
        break;

      default:
        console.log("📖 Available Commands:");
        console.log("======================");
        console.log(
          "  add <key> [enabled] [description]     - Add a new feature flag",
        );
        console.log(
          "  remove <key>                          - Remove a feature flag",
        );
        console.log(
          "  toggle <key>                          - Toggle a feature flag",
        );
        console.log(
          "  enable <key>                          - Enable a feature flag",
        );
        console.log(
          "  disable <key>                         - Disable a feature flag",
        );
        console.log(
          "  list                                  - List all feature flags",
        );
        console.log(
          "  update-description <key> <desc>      - Update feature flag description",
        );
        console.log("");
        console.log("📝 Examples:");
        console.log("============");
        console.log(
          '  npm run feature-flags add showKpis true "Show KPI components"',
        );
        console.log(
          '  npm run feature-flags add showTimesheet false "Show timesheet components"',
        );
        console.log("  npm run feature-flags toggle showKpis");
        console.log("  npm run feature-flags enable showTimesheet");
        console.log("  npm run feature-flags disable showKpis");
        console.log("  npm run feature-flags list");
        console.log("  npm run feature-flags remove oldFeature");
        console.log("");
        break;
    }
  } catch (error) {
    console.error("❌ Error:", error.message);
    process.exit(1);
  } finally {
    await app.close();
  }
}

bootstrap();
