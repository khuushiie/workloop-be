#!/usr/bin/env ts-node

import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import {
  LeaveTransactionV2,
  LeaveTransactionSchemaV2,
} from '../v2/leave/schemas/leave-transaction.schema.v2';
import { Model } from 'mongoose';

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
      { name: LeaveTransactionV2.name, schema: LeaveTransactionSchemaV2 },
    ]),
  ],
})
class FixLeaveTransactionIndexModule {}

async function fixLeaveTransactionIndex() {
  const app = await NestFactory.createApplicationContext(
    FixLeaveTransactionIndexModule,
    {
      logger: ['log', 'error', 'warn'],
    },
  );

  try {
    const leaveTransactionModel = app.get<Model<any>>(
      getModelToken(LeaveTransactionV2.name),
    );

    console.log('🔍 Checking leave_transactions_v2 indexes...');
    console.log('='.repeat(70));

    // Get current indexes
    const indexes = await leaveTransactionModel.collection.indexes();
    
    console.log('\n📋 Current indexes:');
    indexes.forEach((index: any) => {
      console.log(`   - ${index.name}: ${JSON.stringify(index.key)}`);
      if (index.unique) {
        console.log(`     (UNIQUE)`);
      }
    });

    // Check for the problematic unique index
    const problematicIndex = 'userId_1_leaveType_1_year_1_month_1_type_1';
    const indexExists = indexes.some((idx: any) => idx.name === problematicIndex);

    if (indexExists) {
      console.log(`\n⚠️  Found problematic unique index: ${problematicIndex}`);
      console.log('   This index prevents multiple transactions of the same type in a month');
      console.log('   Dropping this index...\n');

      try {
        await leaveTransactionModel.collection.dropIndex(problematicIndex);
        console.log(`✅ Successfully dropped index: ${problematicIndex}`);
      } catch (error: any) {
        if (error.codeName === 'IndexNotFound') {
          console.log(`ℹ️  Index ${problematicIndex} not found (already dropped)`);
        } else {
          throw error;
        }
      }
    } else {
      console.log(`\n✅ Problematic index not found. Database is already fixed!`);
    }

    // Verify remaining indexes
    const updatedIndexes = await leaveTransactionModel.collection.indexes();
    
    console.log('\n📋 Updated indexes:');
    updatedIndexes.forEach((index: any) => {
      console.log(`   - ${index.name}: ${JSON.stringify(index.key)}`);
      if (index.unique) {
        console.log(`     (UNIQUE)`);
      }
    });

    console.log('\n' + '='.repeat(70));
    console.log('✅ Leave transaction index fix completed successfully!');
    console.log('='.repeat(70));
    console.log('\nℹ️  You can now pull back leaves without duplicate key errors.');
    console.log('   Multiple credit/debit transactions per month are now allowed.');
    console.log('='.repeat(70));
  } catch (error) {
    console.error('❌ Failed to fix leave transaction index:', error);
    if (error instanceof Error) {
      console.error('Error message:', error.message);
      console.error('Stack trace:', error.stack);
    }
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

fixLeaveTransactionIndex();
