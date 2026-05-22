import { NestFactory } from "@nestjs/core";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { MongooseModule, getModelToken } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import * as fs from "fs";
import * as path from "path";

const DEFAULT_ORG_ID = new Types.ObjectId("69b8fcbe70c6935becd6d980");
import {
  MasterConfigV2,
  MasterConfigSchemaV2,
  MasterConfigDocumentV2,
} from "../v2/master-config/schemas";

interface MasterConfigData {
  categoryName: string;
  displayName: string;
  filterCode: string;
  categoryCode: string;
  isActive?: boolean;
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
      { name: MasterConfigV2.name, schema: MasterConfigSchemaV2 },
    ]),
  ],
})
class SeedMasterConfigModule {}

async function seedMasterConfigV2() {
  const app = await NestFactory.createApplicationContext(
    SeedMasterConfigModule,
  );

  try {
    const masterConfigModel = app.get<Model<MasterConfigDocumentV2>>(
      getModelToken(MasterConfigV2.name),
    );

    const jsonPath = path.join(__dirname, "data", "filter-data.json");

    if (!fs.existsSync(jsonPath)) {
      throw new Error(`JSON file not found at: ${jsonPath}`);
    }

    const rawData = fs.readFileSync(jsonPath, "utf-8");
    const configData: MasterConfigData[] = JSON.parse(rawData);

    console.log("🌱 Starting MasterConfig V2 data seeding...\n");
    console.log(`📄 Found ${configData.length} records to process\n`);

    let insertedCount = 0;
    let updatedCount = 0;
    let errorCount = 0;

    for (const config of configData) {
      try {
        const existing = await masterConfigModel.findOne({
          categoryCode: config.categoryCode,
          filterCode: config.filterCode,
        });

        if (existing) {
          await masterConfigModel.updateOne(
            {
              categoryCode: config.categoryCode,
              filterCode: config.filterCode,
            },
            {
              $set: {
                categoryName: config.categoryName,
                displayName: config.displayName,
                organizationId: DEFAULT_ORG_ID,
                isActive:
                  config.isActive !== undefined ? config.isActive : true,
              },
            },
          );
          console.log(
            `🔄 Updated: ${config.displayName} (${config.categoryName})`,
          );
          updatedCount++;
        } else {
          await masterConfigModel.create({
            ...config,
            organizationId: DEFAULT_ORG_ID,
            isActive: config.isActive !== undefined ? config.isActive : true,
          });
          console.log(
            `✅ Inserted: ${config.displayName} (${config.categoryName})`,
          );
          insertedCount++;
        }
      } catch (error) {
        console.error(
          `❌ Error processing ${config.displayName}:`,
          error.message,
        );
        errorCount++;
      }
    }

    console.log("\n" + "=".repeat(50));
    console.log("📊 MasterConfig V2 Seeding Summary:");
    console.log("=".repeat(50));
    console.log(`   ✅ Inserted:  ${insertedCount}`);
    console.log(`   🔄 Updated:   ${updatedCount}`);
    console.log(`   ❌ Errors:    ${errorCount}`);
    console.log(`   📝 Total:     ${configData.length}`);
    console.log("=".repeat(50) + "\n");

    console.log("✨ MasterConfig V2 seeding completed successfully!\n");
  } catch (error) {
    console.error("❌ Seeding failed:", error);
    process.exit(1);
  } finally {
    await app.close();
  }
}

seedMasterConfigV2()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Fatal error:", error);
    process.exit(1);
  });
