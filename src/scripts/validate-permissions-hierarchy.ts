/**
 * Validates permissions-v1.json hierarchy:
 * - Every parentId references an existing _id
 * - Exactly one root (parentId null)
 * - No cycles
 * - Topological order exists
 * Prints tree summary.
 */
import * as fs from "fs";
import * as path from "path";

interface V1Row {
  _id: { $oid: string } | string;
  code: string;
  name: string;
  type: string;
  parentId?: { $oid: string } | null;
  order: number;
}

function id(row: V1Row): string {
  return typeof row._id === "string" ? row._id : (row._id?.$oid ?? "");
}

function parentId(row: V1Row): string | null {
  if (row.parentId == null) return null;
  return typeof row.parentId === "object" && "$oid" in row.parentId
    ? row.parentId.$oid
    : null;
}

function topologicalSort(rows: V1Row[]): V1Row[] {
  const added = new Set<string>();
  const ordered: V1Row[] = [];
  let remaining = rows.slice();

  while (remaining.length > 0) {
    const next = remaining.filter((r) => {
      const pid = parentId(r);
      if (pid == null) return true;
      return added.has(pid);
    });
    if (next.length === 0) {
      throw new Error(
        `Cycle or missing parent. Unprocessed: ${remaining.map((r) => r.code).join(", ")}`,
      );
    }
    for (const r of next) {
      ordered.push(r);
      added.add(id(r));
    }
    remaining = remaining.filter((r) => !next.includes(r));
  }
  return ordered;
}

function main() {
  const jsonPath = path.join(__dirname, "data", "permissions-v1.json");
  if (!fs.existsSync(jsonPath)) {
    console.error("File not found:", jsonPath);
    process.exit(1);
  }

  const rows: V1Row[] = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
  if (!Array.isArray(rows) || rows.length === 0) {
    console.error("No permissions in file");
    process.exit(1);
  }

  const idToRow = new Map<string, V1Row>();
  for (const r of rows) idToRow.set(id(r), r);

  const errors: string[] = [];
  let roots = 0;

  for (const r of rows) {
    const pid = parentId(r);
    if (pid == null) {
      roots++;
      continue;
    }
    if (!idToRow.has(pid)) {
      errors.push(
        `Code "${r.code}" has parentId ${pid} but no permission with _id ${pid} exists`,
      );
    }
  }

  if (roots !== 1) {
    errors.push(`Expected exactly one root (parentId null), found ${roots}`);
  }

  if (errors.length > 0) {
    console.error("Validation failed:\n");
    errors.forEach((e) => console.error("  -", e));
    process.exit(1);
  }

  const ordered = topologicalSort(rows);
  const byParent = new Map<string | null, V1Row[]>();
  for (const r of ordered) {
    const pid = parentId(r);
    if (!byParent.has(pid)) byParent.set(pid, []);
    byParent.get(pid)!.push(r);
  }

  function tree(pid: string | null, indent: string): void {
    const children = byParent.get(pid) ?? [];
    for (const r of children.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
      console.log(`${indent}${r.code} (${r.type}) [${r.name}]`);
      tree(id(r), indent + "  ");
    }
  }

  console.log("Hierarchy is valid. Tree (by order):\n");
  tree(null, "");
  console.log(
    "\nTotal:",
    ordered.length,
    "permissions. Topological order: OK.",
  );
}

main();
