#!/usr/bin/env ts-node

import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { getModelToken } from "@nestjs/mongoose";
import { User, UserDocument } from "../users/schemas/user.schema";
import { Model } from "mongoose";
import * as bcrypt from "bcryptjs";

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  try {
    const userModel = app.get<Model<UserDocument>>(getModelToken(User.name));

    const email = "Devang@hrms.local";
    const username = "Devang";
    const plainPassword = "Devang@123";

    const existing = await userModel.findOne({ email }).exec();
    const passwordHash = await bcrypt.hash(plainPassword, 10);

    if (existing) {
      existing.password = passwordHash;
      existing.username = username;
      existing.role = "Employee";
      existing.department = existing.department || "Engineering";
      existing.joinDate = existing.joinDate || new Date().toISOString();
      await existing.save();
      console.log("✅ Test user updated:");
    } else {
      await userModel.create({
        username,
        email,
        password: passwordHash,
        role: "Employee",
        name: "Test User",
        department: "Engineering",
        joinDate: new Date().toISOString(),
      });
      console.log("✅ Test user created:");
    }

    console.log("   Email:    ", email);
    console.log("   Username: ", username);
    console.log("   Password: ", plainPassword);
  } catch (error) {
    console.error("❌ Failed to seed test user:", error?.message || error);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

bootstrap();
