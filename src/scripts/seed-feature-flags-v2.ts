import { NestFactory } from "@nestjs/core";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { MongooseModule, getModelToken } from "@nestjs/mongoose";
import { Model } from "mongoose";
import * as fs from "fs";
import * as path from "path";
import {
  FeatureFlagV2,
  FeatureFlagSchemaV2,
  FeatureFlagDocumentV2,
} from "../v2/feature-flags/schemas";
import {
  FeatureFlag,
  FeatureFlagSchema,
  FeatureFlagDocument,
} from "../kpi/schemas/feature-flag.schema";
import { FeatureFlagCategory } from "../v2/common/constants";

interface FeatureFlagData {
  key: string;
  name: string;
  enabled: boolean;
  description?: string;
  category?: FeatureFlagCategory;
}

// Minimal module for seeding
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ".env",
    }),
    MongooseModule.forRoot(
      process.env.MONGODB_URI || "mongodb://tsm:tsm8808@34.9.228.73:27017/hrms",
    ),
    MongooseModule.forFeature([
      { name: FeatureFlagV2.name, schema: FeatureFlagSchemaV2 },
      { name: FeatureFlag.name, schema: FeatureFlagSchema },
    ]),
  ],
})
class SeedFeatureFlagsModule {}

/**
 * Determine the category for a feature flag based on its key
 */
function determineCategory(key: string): FeatureFlagCategory {
  const lowerKey = key.toLowerCase();

  // Workflow flags
  if (
    lowerKey.includes("workflow") ||
    lowerKey === "leave_workflow" ||
    lowerKey === "ar_workflow" ||
    lowerKey === "timesheet_workflow"
  ) {
    return FeatureFlagCategory.WORKFLOW;
  }

  // Module version flags
  if (
    lowerKey.startsWith("use_v2_") ||
    lowerKey.includes("v2") ||
    lowerKey.includes("version")
  ) {
    return FeatureFlagCategory.MODULE_VERSION;
  }

  // UI Visibility flags (default for show* flags)
  if (
    lowerKey.startsWith("show") ||
    lowerKey.includes("visibility") ||
    lowerKey.includes("display")
  ) {
    return FeatureFlagCategory.UI_VISIBILITY;
  }

  // Default to UI_VISIBILITY
  return FeatureFlagCategory.UI_VISIBILITY;
}

/**
 * Load feature flags from JSON file if it exists
 */
function loadFromJsonFile(): FeatureFlagData[] | null {
  const jsonPath = path.join(__dirname, "data", "feature-flags.json");

  if (!fs.existsSync(jsonPath)) {
    return null;
  }

  try {
    const rawData = fs.readFileSync(jsonPath, "utf-8");
    const data: FeatureFlagData[] = JSON.parse(rawData);
    
    // Validate required fields
    const validData = data.filter((flag) => {
      if (!flag.key) {
        console.warn(`⚠️  Skipping flag with missing key: ${JSON.stringify(flag)}`);
        return false;
      }
      if (!flag.name) {
        console.warn(`⚠️  Flag '${flag.key}' missing name, using key as name`);
        flag.name = flag.key;
      }
      return true;
    });
    
    return validData;
  } catch (error) {
    console.error(`⚠️  Error reading JSON file: ${error.message}`);
    return null;
  }
}

/**
 * Load feature flags from v1 database
 */
async function loadFromV1Database(
  v1Model: Model<FeatureFlagDocument>,
): Promise<FeatureFlagData[]> {
  const v1Flags = await v1Model.find().lean().exec();

  return v1Flags
    .filter((flag) => flag.key) // Filter out flags without keys
    .map((flag) => ({
      key: flag.key,
      name: flag.name || flag.key,
      enabled: flag.enabled ?? false,
      description: flag.description,
      category: determineCategory(flag.key),
    }));
}

async function seedFeatureFlagsV2() {
  const app = await NestFactory.createApplicationContext(
    SeedFeatureFlagsModule,
  );

  try {
    const v2Model = app.get<Model<FeatureFlagDocumentV2>>(
      getModelToken(FeatureFlagV2.name),
    );
    const v1Model = app.get<Model<FeatureFlagDocument>>(
      getModelToken(FeatureFlag.name),
    );

    console.log("🌱 Starting Feature Flags V2 data seeding...\n");

    // Try to load from JSON file first
    let flagData: FeatureFlagData[] | null = loadFromJsonFile();

    if (flagData) {
      console.log(`📄 Found ${flagData.length} flags in JSON file\n`);
    } else {
      // Fallback to v1 database
      console.log("📄 JSON file not found, loading from V1 database...\n");
      flagData = await loadFromV1Database(v1Model);
      console.log(`📄 Found ${flagData.length} flags in V1 database\n`);
    }

    if (!flagData || flagData.length === 0) {
      console.log("⚠️  No feature flags found to seed");
      return;
    }

    let insertedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    for (const flag of flagData) {
      try {
        // Ensure category is set
        const category = flag.category || determineCategory(flag.key);

        const existing = await v2Model.findOne({ key: flag.key });

        if (existing) {
          // Update existing flag
          await v2Model.updateOne(
            { key: flag.key },
            {
              $set: {
                name: flag.name,
                enabled: flag.enabled,
                description: flag.description,
                category: category,
              },
            },
          );
          console.log(`🔄 Updated: ${flag.key} (${flag.name})`);
          updatedCount++;
        } else {
          // Insert new flag
          await v2Model.create({
            key: flag.key,
            name: flag.name,
            enabled: flag.enabled,
            description: flag.description,
            category: category,
          });
          console.log(`✅ Inserted: ${flag.key} (${flag.name}) [${category}]`);
          insertedCount++;
        }
      } catch (error: any) {
        console.error(`❌ Error processing ${flag.key}:`, error.message);
        errorCount++;
      }
    }

    console.log("\n" + "=".repeat(50));
    console.log("📊 Feature Flags V2 Seeding Summary:");
    console.log("=".repeat(50));
    console.log(`   ✅ Inserted:  ${insertedCount}`);
    console.log(`   🔄 Updated:   ${updatedCount}`);
    console.log(`   ⏭️  Skipped:   ${skippedCount}`);
    console.log(`   ❌ Errors:    ${errorCount}`);
    console.log(`   📝 Total:     ${flagData.length}`);
    console.log("=".repeat(50) + "\n");

    console.log("✨ Feature Flags V2 seeding completed successfully!\n");
  } catch (error) {
    console.error("❌ Seeding failed:", error);
    process.exit(1);
  } finally {
    await app.close();
  }
}

seedFeatureFlagsV2()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Fatal error:", error);
    process.exit(1);
  });

