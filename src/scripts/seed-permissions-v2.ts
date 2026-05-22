import { NestFactory } from "@nestjs/core";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { MongooseModule, getModelToken } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Types } from "mongoose";
import * as fs from "fs";
import * as path from "path";
import {
  PermissionV2,
  PermissionSchemaV2,
  PermissionDocumentV2,
} from "../v2/rbac/schemas";
import { PermissionType } from "../v2/rbac/enums";

/**
 * V2 Permission schema (permissions_v2): code, name, type, parentId, order + timestamps.
 * This script seeds exactly those fields and preserves v1 _id on insert for id parity.
 */

interface V1PermissionRow {
  _id: { $oid: string } | string;
  code: string;
  name: string;
  type: string;
  parentId?: { $oid: string } | null;
  order: number;
}

function getV1Id(row: V1PermissionRow): string {
  return typeof row._id === "string" ? row._id : (row._id?.$oid ?? "");
}

function getParentV1Id(row: V1PermissionRow): string | null {
  if (row.parentId == null) return null;
  return typeof row.parentId === "object" && "$oid" in row.parentId
    ? row.parentId.$oid
    : null;
}

/**
 * Topologically sort permissions so parents are always before children.
 * Returns ordered array (roots first, then their children, etc.).
 */
function topologicalSort(rows: V1PermissionRow[]): V1PermissionRow[] {
  const idToRow = new Map<string, V1PermissionRow>();
  for (const r of rows) idToRow.set(getV1Id(r), r);

  const ordered: V1PermissionRow[] = [];
  const added = new Set<string>();
  let remaining = rows.slice();

  while (remaining.length > 0) {
    const next = remaining.filter((r) => {
      const parentId = getParentV1Id(r);
      if (parentId == null) return true;
      return added.has(parentId);
    });
    if (next.length === 0) {
      const codes = remaining.map((r) => r.code).join(", ");
      throw new Error(
        `Cannot resolve parent order (cycle or missing parent?). Unprocessed: ${codes}`,
      );
    }
    for (const r of next) {
      ordered.push(r);
      added.add(getV1Id(r));
    }
    remaining = remaining.filter((r) => !next.includes(r));
  }

  return ordered;
}

function parseType(type: string): PermissionType {
  const t = type as PermissionType;
  if (
    t === PermissionType.MODULE ||
    t === PermissionType.SUBMODULE ||
    t === PermissionType.ACTION
  ) {
    return t;
  }
  if (type === "ROOT") return PermissionType.ROOT;
  throw new Error(`Invalid permission type: ${type}`);
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ".env",
    }),
    MongooseModule.forRoot(
      process.env.MONGODB_URI || "mongodb://tsm:tsm8808@34.9.228.73:27017/hrms",
    ),
    MongooseModule.forFeature([
      { name: PermissionV2.name, schema: PermissionSchemaV2 },
    ]),
  ],
})
class SeedPermissionsModule {}

async function seedPermissionsV2() {
  const app = await NestFactory.createApplicationContext(SeedPermissionsModule);

  try {
    const permissionModel = app.get<Model<PermissionDocumentV2>>(
      getModelToken(PermissionV2.name),
    );

    const jsonPath = path.join(__dirname, "data", "permissions-v1.json");
    if (!fs.existsSync(jsonPath)) {
      throw new Error(`Data file not found: ${jsonPath}`);
    }

    const rawData = fs.readFileSync(jsonPath, "utf-8");
    const rows: V1PermissionRow[] = JSON.parse(rawData);

    if (!Array.isArray(rows) || rows.length === 0) {
      console.log("⚠️  No permissions found in data file");
      return;
    }

    console.log("🌱 Starting Permissions V2 seeding...\n");
    console.log(
      `📄 Loaded ${rows.length} permissions from permissions-v1.json\n`,
    );

    const ordered = topologicalSort(rows);
    const codeToV2Id: Record<string, string> = {};
    let insertedCount = 0;
    let updatedCount = 0;
    let errorCount = 0;

    for (const row of ordered) {
      try {
        const parentV1Id = getParentV1Id(row);
        const parentV2Id =
          parentV1Id != null
            ? codeToV2Id[
                rows.find((r) => getV1Id(r) === parentV1Id)?.code ?? ""
              ]
            : null;

        const type = parseType(row.type);
        const updatePayload = {
          name: row.name,
          type,
          parentId: parentV2Id != null ? new Types.ObjectId(parentV2Id) : null,
          order: row.order ?? 0,
        };

        const existing = await permissionModel
          .findOne({ code: row.code })
          .lean();

        if (existing) {
          await permissionModel.updateOne(
            { code: row.code },
            { $set: updatePayload },
          );
          codeToV2Id[row.code] = (existing._id as Types.ObjectId).toString();
          console.log(`🔄 Updated: ${row.code} (${row.name}) [${type}]`);
          updatedCount++;
        } else {
          // Preserve v1 _id so v2 documents have the same ids as v1 (for roles/user_permissions refs)
          const v1Id = getV1Id(row);
          const doc = await permissionModel.create({
            _id: new Types.ObjectId(v1Id),
            code: row.code,
            name: row.name,
            type,
            parentId:
              parentV2Id != null ? new Types.ObjectId(parentV2Id) : null,
            order: row.order ?? 0,
          });
          codeToV2Id[row.code] = (doc._id as Types.ObjectId).toString();
          console.log(
            `✅ Inserted: ${row.code} (${row.name}) [${type}] (id preserved)`,
          );
          insertedCount++;
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`❌ Error processing ${row.code}:`, message);
        errorCount++;
      }
    }

    console.log("\n" + "=".repeat(50));
    console.log("📊 Permissions V2 Seeding Summary:");
    console.log("=".repeat(50));
    console.log(`   ✅ Inserted:  ${insertedCount}`);
    console.log(`   🔄 Updated:   ${updatedCount}`);
    console.log(`   ❌ Errors:    ${errorCount}`);
    console.log(`   📝 Total:     ${rows.length}`);
    console.log("=".repeat(50) + "\n");

    console.log("✨ Permissions V2 seeding completed.\n");
  } catch (error) {
    console.error("❌ Seeding failed:", error);
    process.exit(1);
  } finally {
    await app.close();
  }
}

seedPermissionsV2()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Fatal error:", err);
    process.exit(1);
  });
