/**
 * Script to fix null designation and department fields in users_v2
 * Sets default values for users who don't have these fields populated
 */
import { MongoClient, ObjectId } from 'mongodb';
import * as dotenv from 'dotenv';
import * as readline from 'readline';

dotenv.config();

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function askQuestion(query: string): Promise<string> {
  return new Promise((resolve) => rl.question(query, resolve));
}

async function fixNullUserFields() {
  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/hrms';
  const client = new MongoClient(mongoUri);

  try {
    await client.connect();
    console.log('✅ Connected to MongoDB\n');

    const db = client.db();

    // Count users with null fields
    const nullDesignationCount = await db.collection('users_v2').countDocuments({ designation: null });
    const nullDepartmentCount = await db.collection('users_v2').countDocuments({ department: null });

    console.log('═══════════════════════════════════════════════════════');
    console.log('     FIX NULL FIELDS IN users_v2');
    console.log('═══════════════════════════════════════════════════════\n');

    console.log(`⚠️  Found ${nullDesignationCount} users with NULL designation`);
    console.log(`⚠️  Found ${nullDepartmentCount} users with NULL department\n`);

    if (nullDesignationCount === 0 && nullDepartmentCount === 0) {
      console.log('✅ No null fields found. Nothing to fix!');
      await client.close();
      rl.close();
      return;
    }

    // Get available master configs
    const departments = await db.collection('master_configs_v2')
      .find({ categoryCode: 'department' })
      .toArray();
    
    const designations = await db.collection('master_configs_v2')
      .find({ categoryCode: 'designation' })
      .toArray();

    if (departments.length === 0 || designations.length === 0) {
      console.log('❌ ERROR: Master configs not found!');
      console.log('   Please run: npm run seed:master-configs-v2');
      await client.close();
      rl.close();
      process.exit(1);
    }

    console.log('📋 Available Options:\n');
    
    console.log('Departments:');
    departments.forEach((d: any, i: number) => {
      console.log(`   ${i + 1}. ${d.displayName} (${d.filterCode})`);
    });

    console.log('\nDesignations:');
    designations.forEach((d: any, i: number) => {
      console.log(`   ${i + 1}. ${d.displayName} (${d.filterCode})`);
    });

    console.log('\n');

    // Ask user which defaults to use
    const deptChoice = await askQuestion(`Select default department (1-${departments.length}, or 0 to skip): `);
    const desgChoice = await askQuestion(`Select default designation (1-${designations.length}, or 0 to skip): `);

    const deptIndex = parseInt(deptChoice) - 1;
    const desgIndex = parseInt(desgChoice) - 1;

    let updated = 0;

    // Update designation
    if (desgIndex >= 0 && desgIndex < designations.length) {
      const defaultDesignation = designations[desgIndex];
      const result = await db.collection('users_v2').updateMany(
        { designation: null },
        { $set: { designation: defaultDesignation._id } }
      );
      console.log(`\n✅ Updated ${result.modifiedCount} users with designation: ${defaultDesignation.displayName}`);
      updated += result.modifiedCount;
    }

    // Update department
    if (deptIndex >= 0 && deptIndex < departments.length) {
      const defaultDepartment = departments[deptIndex];
      const result = await db.collection('users_v2').updateMany(
        { department: null },
        { $set: { department: defaultDepartment._id } }
      );
      console.log(`✅ Updated ${result.modifiedCount} users with department: ${defaultDepartment.displayName}`);
      updated += result.modifiedCount;
    }

    console.log(`\n🎉 Total users updated: ${updated}`);
    console.log('\n💡 Note: Reporting and functional managers are intentionally left as null');
    console.log('   These should be set individually per user based on organizational structure.\n');

    await client.close();
    rl.close();
  } catch (error) {
    console.error('❌ Error:', error);
    await client.close();
    rl.close();
    process.exit(1);
  }
}

fixNullUserFields();
