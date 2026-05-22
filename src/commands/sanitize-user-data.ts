#!/usr/bin/env ts-node

import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { getModelToken } from "@nestjs/mongoose";
import { User } from "../users/schemas/user.schema";

type SanitizedFields = {
  salary?: number;
  houseRentAllowance?: number;
  transportAllowance?: number;
  medicalAllowance?: number;
  specialAllowance?: number;
  performanceBonus?: number;
  otherAllowances?: number;
  pfPercentage?: number;
  professionalTax?: number;
  tdsPercentage?: number;
  bankDetails?: any;
  address?: any;
  emergencyContact?: any;
  aadharCardNo?: string;
  panCardNo?: string;
  uanNumber?: string;
  dob?: string;
};

const ZERO_NUMERIC_FIELDS: (keyof SanitizedFields)[] = [
  "salary",
  "houseRentAllowance",
  "transportAllowance",
  "medicalAllowance",
  "specialAllowance",
  "performanceBonus",
  "otherAllowances",
  "pfPercentage",
  "professionalTax",
  "tdsPercentage",
];

const CLEAR_OBJECT_FIELDS: (keyof SanitizedFields)[] = [
  "bankDetails",
  "address",
  "emergencyContact",
];

const CLEAR_STRING_FIELDS: (keyof SanitizedFields)[] = [
  "aadharCardNo",
  "panCardNo",
  "uanNumber",
  "dob",
];

async function bootstrap() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const specificUsersArg = args.find((arg) => arg.startsWith("--user="));
  const targetUserIds = specificUsersArg
    ? specificUsersArg
        .replace("--user=", "")
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean)
    : null;

  const app = await NestFactory.createApplicationContext(AppModule);
  try {
    const userModel = app.get(getModelToken(User.name)) as any;
    const query = targetUserIds
      ? { _id: { $in: targetUserIds } }
      : { role: { $in: ["Employee", "Manager", "HR"] } };

    const users: Array<{ _id: string }> = await userModel
      .find(query)
      .select({ _id: 1 })
      .lean();

    if (!users.length) {
      console.log("ℹ️  No users matched the criteria.");
      return;
    }

    console.log(
      `Sanitizing ${users.length} user(s)${dryRun ? " (dry-run mode)" : ""}...`,
    );

    let updated = 0;
    for (const user of users) {
      const update: SanitizedFields = {};
      const mutableUpdate = update as Record<string, any>;

      ZERO_NUMERIC_FIELDS.forEach((field) => {
        mutableUpdate[field as string] = 0;
      });
      CLEAR_OBJECT_FIELDS.forEach((field) => {
        mutableUpdate[field as string] = {};
      });
      CLEAR_STRING_FIELDS.forEach((field) => {
        mutableUpdate[field as string] = "";
      });

      if (!dryRun) {
        await userModel.updateOne({ _id: user._id }, { $set: update });
      }

      updated += 1;
      console.log(
        `${dryRun ? "🔍" : "✅"} ${
          dryRun ? "Would sanitize" : "Sanitized"
        } user ${user._id}`,
      );
    }

    console.log(
      `\n${dryRun ? "Previewed" : "Sanitized"} ${updated} user(s) successfully.`,
    );
  } catch (error: any) {
    console.error("❌ Failed to sanitize user data:", error?.message || error);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

bootstrap();
