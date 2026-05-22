import { Types } from "mongoose";

/**
 * Utility functions for user access operations
 */

/**
 * Sanitize array of IDs - filter valid ObjectIds and convert to strings
 */
export function sanitizeIds(ids: string[] = []): string[] {
  return ids.filter((id) => Types.ObjectId.isValid(id)).map(String);
}

/**
 * Parse pagination query parameters
 */
export function parsePagination(
  pageRaw?: string,
  limitRaw?: string,
): { page: number | null; limit: number; isPaginated: boolean } {
  const page = pageRaw ? Math.max(parseInt(pageRaw, 10) || 1, 1) : null;
  const limit = limitRaw ? Math.max(parseInt(limitRaw, 10) || 10, 1) : 10;
  return { page, limit, isPaginated: !!page };
}

/**
 * Compose full name from user document
 */
export function composeUserName(user: {
  name?: string;
  firstName?: string;
  lastName?: string;
  username?: string;
  workEmail?: string;
}): string {
  return (
    user.name ||
    [user.firstName, user.lastName].filter(Boolean).join(" ").trim() ||
    user.username ||
    user.workEmail ||
    ""
  );
}

/**
 * Build map of role IDs to role names
 */
export function buildRoleNameMap(
  roles: Array<{ _id: any; name: string }>,
): Map<string, string> {
  const map = new Map<string, string>();
  roles.forEach((role) => {
    map.set(String(role._id), role.name);
  });
  return map;
}

/**
 * Build map of manager IDs to manager names
 */
export function buildManagerNameMap(
  managers: Array<{
    _id: any;
    name?: string;
    firstName?: string;
    lastName?: string;
    username?: string;
    workEmail?: string;
  }>,
): Map<string, string> {
  const map = new Map<string, string>();
  managers.forEach((manager) => {
    const name = composeUserName(manager);
    if (name) {
      map.set(String(manager._id), name);
    }
  });
  return map;
}

/**
 * Extract unique role IDs from user documents
 */
export function extractRoleIds(users: Array<{ roleId?: any }>): string[] {
  return Array.from(
    new Set(
      users
        .map((doc) => doc.roleId)
        .filter((id) => Boolean(id))
        .map((id) => String(id)),
    ),
  );
}

/**
 * Extract unique manager IDs from user documents
 */
export function extractManagerIds(
  users: Array<{
    reportingManager?: any;
    functionalManager?: any;
  }>,
): string[] {
  return Array.from(
    new Set(
      users
        .flatMap((doc) => [doc.reportingManager, doc.functionalManager])
        .filter((id) => Boolean(id))
        .map((id) => String(id)),
    ),
  );
}
