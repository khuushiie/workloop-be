#!/usr/bin/env ts-node

import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import {
  WorkflowDefinitionV2,
  WorkflowDefinitionSchemaV2,
  WorkflowDefinitionDocumentV2,
} from '../v2/workflow/schemas/workflow-definition.schema.v2';
import { Model } from 'mongoose';

// Minimal module for updating workflow
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    MongooseModule.forRoot(
      process.env.MONGODB_URI ||
        'mongodb://tsm:tsm8808@34.9.228.73:27017/hrms',
    ),
    MongooseModule.forFeature([
      { name: WorkflowDefinitionV2.name, schema: WorkflowDefinitionSchemaV2 },
    ]),
  ],
})
class UpdateLeaveWorkflowModule {}

async function updateLeaveWorkflow() {
  const app = await NestFactory.createApplicationContext(
    UpdateLeaveWorkflowModule,
    {
      logger: ['log', 'error', 'warn'],
    },
  );

  try {
    const workflowModel = app.get<Model<WorkflowDefinitionDocumentV2>>(
      getModelToken(WorkflowDefinitionV2.name),
    );

    console.log('🚀 Updating Leave Workflow Definition for Multi-Level Approval...');
    console.log('='.repeat(70));

    // Find the existing leave workflow definition by name
    const existing = await workflowModel.findOne({
      name: { $regex: /leave/i },
    });

    if (existing) {
      console.log('✅ Found existing leave workflow definition');
      console.log(`   Current steps: ${existing.steps.length}`);
      
      // Log current configuration
      existing.steps.forEach((step: any, index: number) => {
        console.log(
          `   Step ${index + 1}: groupId=${step.groupId} (sequence: ${step.sequence}, canBeSkipped: ${step.canBeSkipped})`,
        );
      });

      console.log('\n📝 Updating workflow...');

      await existing.save();

      console.log('✅ Successfully updated leave workflow definition');
    } else {
      console.log('⚠️  Leave workflow definition not found.');
    }

    console.log('\n' + '='.repeat(70));
    console.log('✅ Leave workflow update completed!');
    console.log('='.repeat(70));
  } catch (error) {
    console.error('❌ Failed to update leave workflow:', error);
    if (error instanceof Error) {
      console.error('Error message:', error.message);
      console.error('Stack trace:', error.stack);
    }
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

updateLeaveWorkflow();

