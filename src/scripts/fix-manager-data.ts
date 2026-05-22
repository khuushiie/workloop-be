import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { Model } from "mongoose";
import { getModelToken } from "@nestjs/mongoose";
import { User, UserDocument } from "../users/schemas/user.schema";

async function fixManagerData() {
  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const userModel = app.get<Model<UserDocument>>(getModelToken(User.name));

    console.log("Starting fix of manager data...");

    // Find and fix users with empty string manager fields
    const result1 = await userModel
      .updateMany({ reportingManager: "" }, { $unset: { reportingManager: 1 } })
      .exec();

    console.log(
      `Fixed ${result1.modifiedCount} users with empty string manager fields`,
    );

    // Find and fix users with null manager fields (set to undefined)
    const result2 = await userModel
      .updateMany(
        { reportingManager: null },
        { $unset: { reportingManager: 1 } },
      )
      .exec();

    console.log(
      `Fixed ${result2.modifiedCount} users with null manager fields`,
    );

    // Check for any remaining string manager fields
    const usersWithStringManager = await userModel
      .find({
        reportingManager: { $type: "string" },
      })
      .exec();

    if (usersWithStringManager.length > 0) {
      console.log(
        `Found ${usersWithStringManager.length} users with string manager fields:`,
      );
      usersWithStringManager.forEach((user) => {
        console.log(
          `- ${user.firstName || ""} ${user.lastName || ""}`.trim() +
            `: reportingManager = "${user.reportingManager}"`,
        );
      });

      // Fix string manager fields by removing them
      const result3 = await userModel
        .updateMany(
          { reportingManager: { $type: "string" } },
          { $unset: { reportingManager: 1 } },
        )
        .exec();

      console.log(
        `Fixed ${result3.modifiedCount} users with string manager fields`,
      );
    }

    // Verify the fix
    const remainingIssues = await userModel
      .find({
        $or: [
          { reportingManager: "" },
          { reportingManager: null },
          { reportingManager: { $type: "string" } },
        ],
      })
      .exec();

    console.log(
      `Remaining users with manager issues: ${remainingIssues.length}`,
    );

    if (remainingIssues.length === 0) {
      console.log("✅ All manager data has been fixed successfully!");
    } else {
      console.log("⚠️ Some issues remain:");
      remainingIssues.forEach((user) => {
        console.log(
          `- ${user.firstName || ""} ${user.lastName || ""}`.trim() +
            `: reportingManager = ${user.reportingManager} (${typeof user.reportingManager})`,
        );
      });
    }
  } catch (error) {
    console.error("Error during fix:", error);
  } finally {
    await app.close();
  }
}

fixManagerData();
