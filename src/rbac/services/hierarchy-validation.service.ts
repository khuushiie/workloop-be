import { Injectable } from "@nestjs/common";
import { PermissionMapService } from "./permission-map.service";

/**
 * Dedicated service for hierarchy validation
 * Uses cached permission map for performance
 */
@Injectable()
export class HierarchyValidationService {
  constructor(private readonly permissionMapService: PermissionMapService) {}

  /**
   * Check if setting parentId would create a circular reference
   * Uses in-memory map for O(1) lookups instead of database queries
   */
  async wouldCreateCircularReference(
    permissionId: string,
    newParentId: string | null,
  ): Promise<boolean> {
    if (!newParentId) return false;

    // Quick self-reference check
    if (String(permissionId) === String(newParentId)) {
      return true;
    }

    const permMap = await this.permissionMapService.getMap();

    // Traverse up the parent chain using cached data
    const visited = new Set<string>();
    let currentId: string | null = newParentId;
    let depth = 0;
    const MAX_DEPTH = 100; // Safety limit for very deep hierarchies

    while (currentId && depth < MAX_DEPTH) {
      // If we've seen this node before, there's already a cycle
      if (visited.has(currentId)) {
        return true;
      }
      visited.add(currentId);

      // If we encounter the permission we're trying to update, that's a cycle
      if (String(currentId) === String(permissionId)) {
        return true;
      }

      // Get parent from cached map (O(1) lookup)
      const node = permMap.get(currentId);
      if (!node || !node.parentId) break;

      currentId = node.parentId;
      depth++;
    }

    if (depth >= MAX_DEPTH) {
      console.warn(
        `Max depth reached while checking circular reference for permission ${permissionId}`,
      );
      return true; // Assume cycle if depth limit reached
    }

    return false;
  }

  /**
   * Batch validate multiple permission updates
   * More efficient than validating one by one
   */
  async validateBatchUpdates(
    updates: Array<{ permissionId: string; newParentId: string | null }>,
  ): Promise<
    Array<{ permissionId: string; isValid: boolean; error?: string }>
  > {
    const permMap = await this.permissionMapService.getMap();
    const results: Array<{
      permissionId: string;
      isValid: boolean;
      error?: string;
    }> = [];

    for (const update of updates) {
      try {
        const wouldCreateCycle = await this.wouldCreateCircularReference(
          update.permissionId,
          update.newParentId,
        );
        results.push({
          permissionId: update.permissionId,
          isValid: !wouldCreateCycle,
          error: wouldCreateCycle
            ? "Would create circular reference"
            : undefined,
        });
      } catch (error: any) {
        results.push({
          permissionId: update.permissionId,
          isValid: false,
          error: error.message || "Validation error",
        });
      }
    }

    return results;
  }

  /**
   * Detect all circular references in the permission hierarchy
   * Uses cached map for performance
   */
  async detectCircularReferences(): Promise<
    Array<{
      permissionId: string;
      code: string;
      name: string;
      cyclePath: string[];
    }>
  > {
    const permMap = await this.permissionMapService.getMap();
    const circularRefs: Array<{
      permissionId: string;
      code: string;
      name: string;
      cyclePath: string[];
    }> = [];
    const visited = new Set<string>();
    const inPath = new Set<string>();

    const detectCycle = (permId: string, path: string[]): void => {
      if (inPath.has(permId)) {
        // Found a cycle
        const cycleStart = path.indexOf(permId);
        const cyclePath = path.slice(cycleStart);
        cyclePath.push(permId); // Complete the cycle

        // Add all nodes in the cycle to circularRefs
        cyclePath.slice(0, -1).forEach((id) => {
          const perm = permMap.get(id);
          if (perm && !circularRefs.some((r) => r.permissionId === id)) {
            circularRefs.push({
              permissionId: id,
              code: perm.code,
              name: perm.name,
              cyclePath: cyclePath.slice(0, -1),
            });
          }
        });
        return;
      }

      if (visited.has(permId)) {
        return; // Already processed
      }

      visited.add(permId);
      inPath.add(permId);

      const perm = permMap.get(permId);
      if (perm && perm.parentId) {
        detectCycle(perm.parentId, [...path, permId]);
      }

      inPath.delete(permId);
    };

    // Check all permissions
    for (const permId of permMap.keys()) {
      if (!visited.has(permId)) {
        detectCycle(permId, []);
      }
    }

    return circularRefs;
  }

  /**
   * Validate the entire permission hierarchy
   */
  async validateHierarchy(): Promise<{
    isValid: boolean;
    circularReferences: Array<{
      permissionId: string;
      code: string;
      name: string;
      cyclePath: string[];
    }>;
  }> {
    const circularRefs = await this.detectCircularReferences();
    return {
      isValid: circularRefs.length === 0,
      circularReferences: circularRefs,
    };
  }
}
