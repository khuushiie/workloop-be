/**
 * Minimal Module for Migration Scripts
 *
 * This module only imports the necessary components for database operations,
 * avoiding dependencies on external services like Google Cloud Storage.
 */

import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { MongooseModule } from "@nestjs/mongoose";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ".env",
    }),
    MongooseModule.forRoot(
      process.env.MONGODB_URI || "mongodb://tsm:tsm8808@34.9.228.73:27017/hrms",
    ),
  ],
})
export class MigrationDbModule {}
