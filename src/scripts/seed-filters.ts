import { NestFactory } from "@nestjs/core";
import { Model } from "mongoose";
import { getModelToken } from "@nestjs/mongoose";
import * as fs from "fs";
import * as path from "path";
import { AppModule } from "../app.module";
import { Filters } from "../filters/schemas/filter.schema";

interface FilterData {
  categoryName: string;
  displayName: string;
  filterCode: string;
  categoryCode: string;
  isActive?: boolean;
}

async function seedFilters() {
  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const filtersModel = app.get<Model<Filters>>(getModelToken(Filters.name));

    const jsonPath = path.join(__dirname, "data", "filter-data.json");

    if (!fs.existsSync(jsonPath)) {
      throw new Error(`JSON file not found at: ${jsonPath}`);
    }

    const rawData = fs.readFileSync(jsonPath, "utf-8");
    const filtersData: FilterData[] = JSON.parse(rawData);

    console.log("🌱 Starting filters data seeding...\n");
    console.log(`📄 Found ${filtersData.length} records to process\n`);

    let insertedCount = 0;
    let skippedCount = 0;
    let updatedCount = 0;
    let errorCount = 0;

    for (const filter of filtersData) {
      try {
        const existing = await filtersModel.findOne({
          displayName: filter.displayName,
          categoryCode: filter.categoryCode,
        });

        if (existing) {
          await filtersModel.updateOne(
            {
              displayName: filter.displayName,
              categoryCode: filter.categoryCode,
            },
            {
              $set: {
                categoryName: filter.categoryName,
                filterCode: filter.filterCode,
                isActive:
                  filter.isActive !== undefined ? filter.isActive : true,
              },
            },
          );
          console.log(
            `🔄 Updated: ${filter.displayName} (${filter.categoryName})`,
          );
          updatedCount++;
        } else {
          await filtersModel.create({
            ...filter,
            isActive: filter.isActive !== undefined ? filter.isActive : true,
          });
          console.log(
            `✅ Inserted: ${filter.displayName} (${filter.categoryName})`,
          );
          insertedCount++;
        }
      } catch (error) {
        console.error(
          `❌ Error processing ${filter.displayName}:`,
          error.message,
        );
        errorCount++;
      }
    }

    console.log("\n" + "=".repeat(50));
    console.log("📊 Seeding Summary:");
    console.log("=".repeat(50));
    console.log(`   ✅ Inserted:  ${insertedCount}`);
    console.log(`   🔄 Updated:   ${updatedCount}`);
    console.log(`   ⏭️  Skipped:   ${skippedCount}`);
    console.log(`   ❌ Errors:    ${errorCount}`);
    console.log(`   📝 Total:     ${filtersData.length}`);
    console.log("=".repeat(50) + "\n");

    console.log("✨ Seeding completed successfully!\n");
  } catch (error) {
    console.error("❌ Seeding failed:", error);
    process.exit(1);
  } finally {
    await app.close();
  }
}

seedFilters()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Fatal error:", error);
    process.exit(1);
  });
