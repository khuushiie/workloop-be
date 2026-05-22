#!/usr/bin/env ts-node

import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { RbacPermissionsCommand } from "./rbac-permissions.command";

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const cmd = app.get(RbacPermissionsCommand);

  console.log("RBAC Permissions CLI");
  console.log("=======================\n");

  try {
    await cmd.seedModulesWithViewOnly(true);
  } catch (error: any) {
    console.error("❌Error:", error?.message || error);
  } finally {
    await app.close();
  }
}

bootstrap();
