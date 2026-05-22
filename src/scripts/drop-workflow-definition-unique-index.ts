#!/usr/bin/env ts-node
/**
 * Migration: Drop unique index on workflow_definitions_v2 (moduleId, organizationId)
 *
 * Allows multiple workflow definitions per module per org. Only one can be active.
 * Run once before deploying the multi-workflow-per-module feature.
 *
 * Usage: npx ts-node -r tsconfig-paths/register src/scripts/drop-workflow-definition-unique-index.ts
 */

import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import {
  WorkflowDefinitionV2,
  WorkflowDefinitionSchemaV2,
} from '../v2/workflow/schemas/workflow-definition.schema.v2';
import { Model } from 'mongoose';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    MongooseModule.forRoot(process.env.MONGODB_URI || 'mongodb://localhost:27017/hrms'),
    MongooseModule.forFeature([
      { name: WorkflowDefinitionV2.name, schema: WorkflowDefinitionSchemaV2 },
    ]),
  ],
})
class MigrationModule {}

async function run() {
  const app = await NestFactory.createApplicationContext(MigrationModule, {
    logger: ['log', 'error', 'warn'],
  });

  try {
    const model = app.get<Model<any>>(getModelToken(WorkflowDefinitionV2.name));
    const indexes = await model.collection.indexes();

    const uniqueIndex = indexes.find(
      (idx: any) =>
        idx.unique === true &&
        idx.key?.moduleId === 1 &&
        idx.key?.organizationId === 1,
    );

    if (uniqueIndex) {
      console.log(`Dropping unique index: ${uniqueIndex.name}`);
      await model.collection.dropIndex(uniqueIndex.name);
      console.log('✅ Migration complete. Multiple workflow definitions per module are now allowed.');
    } else {
      console.log('✅ Migration already applied. Unique index not found.');
    }
  } catch (err: any) {
    if (err.codeName === 'IndexNotFound') {
      console.log('✅ Index already dropped.');
    } else {
      throw err;
    }
  } finally {
    await app.close();
  }
}

run();
