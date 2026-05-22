import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { User, UserDocument } from "../users/schemas/user.schema";

async function migrateUserNames() {
  console.log("🚀 Starting user names migration...");

  const app = await NestFactory.createApplicationContext(AppModule);
  const userModel = app.get<Model<UserDocument>>("UserModel");

  try {
    // Find all users that don't have a name field or have an empty name field
    const usersWithoutName = await userModel
      .find({
        $or: [
          { name: { $exists: false } },
          { name: null },
          { name: "" },
          { name: { $regex: /^\s*$/ } }, // matches empty or whitespace-only strings
        ],
        firstName: { $exists: true, $nin: [null, ""] },
        lastName: { $exists: true, $nin: [null, ""] },
      })
      .exec();

    console.log(`📊 Found ${usersWithoutName.length} users without name field`);

    if (usersWithoutName.length === 0) {
      console.log(
        "✅ No users need name migration. All users already have names!",
      );
      return;
    }

    let updatedCount = 0;
    let errorCount = 0;

    // Process each user
    for (const user of usersWithoutName) {
      try {
        const firstName = user.firstName || "";
        const lastName = user.lastName || "";
        const fullName = `${firstName} ${lastName}`.trim();

        if (fullName) {
          await userModel.updateOne(
            { _id: user._id },
            { $set: { name: fullName } },
          );

          updatedCount++;
          console.log(
            `✅ Updated user ${user.workEmail || user.email}: "${fullName}"`,
          );
        } else {
          console.log(
            `⚠️  Skipped user ${user.workEmail || user.email}: No firstName or lastName`,
          );
        }
      } catch (error) {
        errorCount++;
        console.error(
          `❌ Error updating user ${user.workEmail || user.email}:`,
          error.message,
        );
      }
    }

    console.log("\n📈 Migration Summary:");
    console.log(`✅ Successfully updated: ${updatedCount} users`);
    console.log(`❌ Errors: ${errorCount} users`);
    console.log(`📊 Total processed: ${usersWithoutName.length} users`);

    if (updatedCount > 0) {
      console.log("\n🎉 Migration completed successfully!");
    } else {
      console.log("\n⚠️  No users were updated.");
    }
  } catch (error) {
    console.error("💥 Migration failed:", error);
    process.exit(1);
  } finally {
    await app.close();
  }
}

// Run migration if this script is executed directly
if (require.main === module) {
  migrateUserNames()
    .then(() => {
      console.log("🏁 Migration script finished");
      process.exit(0);
    })
    .catch((error) => {
      console.error("💥 Migration script failed:", error);
      process.exit(1);
    });
}

export { migrateUserNames };
