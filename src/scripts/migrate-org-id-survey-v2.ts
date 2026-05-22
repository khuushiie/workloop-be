import { NestFactory } from "@nestjs/core";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { MongooseModule, getConnectionToken, getModelToken } from "@nestjs/mongoose";
import { Connection, Model, Types } from "mongoose";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ".env",
    }),
    MongooseModule.forRoot(
      process.env.MONGODB_URI,
    ),
    MongooseModule.forFeature([{ name: 'surveys_v2', schema: {} , collection: 'surveys_v2' }]),
  ],
})
class UpdateSurveysModule {}

async function migrateSurveysV2() {
  const app = await NestFactory.createApplicationContext(UpdateSurveysModule);

  try {
    const connection = app.get<Connection>(getConnectionToken());
    const db = connection.db;

    const surveysCollection = db.collection('surveys_v2');

    const ORGANIZATION_ID = "699db7c6d34356e6f8e0a7d8"; 

    const orgIdObj = new Types.ObjectId(ORGANIZATION_ID);

    console.log("🚀 Starting migration: Adding organizationId to 'surveys_v2'...");

    const totalDocs = await surveysCollection.countDocuments();
    console.log(`📄 Total documents found in 'surveys_v2': ${totalDocs}`);

    if (totalDocs === 0) {
      console.warn("⚠️ Warning: Collection 'surveys_v2' appears to be empty or does not exist.");
    }

    // Perform the update
    const result = await surveysCollection.updateMany(
      { organizationId: { $exists: false } }, 
      { 
        $set: { organizationId: orgIdObj } 
      }
    );

    console.log("\n" + "=".repeat(50));
    console.log("📊 Migration Summary:");
    console.log("=".repeat(50));
    console.log(` 🔍 Matched:  ${result.matchedCount ?? 0}`);
    console.log(` ✅ Updated:  ${result.modifiedCount ?? 0}`);
    console.log("=".repeat(50) + "\n");

    if (result.modifiedCount > 0) {
      console.log("✨ surveys_v2 updated successfully!\n");
    } else {
      console.log("ℹ️ No documents were updated (they might already have the ID).\n");
    }

  } catch (error) {
    console.error("❌ Migration failed:", error);
    process.exit(1);
  } finally {
    await app.close();
  }
}

migrateSurveysV2()
  .then(() => {
    console.log("Process finished.");
    process.exit(0);
  })
  .catch((error) => {
    console.error("Fatal error:", error);
    process.exit(1);
  });