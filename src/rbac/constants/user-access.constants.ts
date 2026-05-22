/**
 * Constants for user access operations
 */

export const USER_SELECT_FIELDS = {
  name: 1,
  firstName: 1,
  lastName: 1,
  username: 1,
  workEmail: 1,
  employeeId: 1,
  roleId: 1,
  department: 1,
  status: 1,
  reportingManager: 1,
  functionalManager: 1,
} as const;

export const USER_ROLE_SELECT_FIELDS = {
  roleId: 1,
} as const;

export const USER_BASIC_SELECT_FIELDS = {
  role: 1,
  isSuperAdmin: 1,
} as const;

export const ROLE_NAME_SELECT_FIELDS = {
  name: 1,
} as const;

export const ROLE_BASIC_SELECT_FIELDS = {
  name: 1,
  type: 1,
} as const;

export const MANAGER_SELECT_FIELDS = {
  name: 1,
  firstName: 1,
  lastName: 1,
  username: 1,
  workEmail: 1,
} as const;

export const PERMISSION_SELECT_FIELDS = {
  _id: 1,
} as const;

export const PERMISSION_FULL_SELECT_FIELDS = {
  code: 1,
  name: 1,
  type: 1,
  parentId: 1,
  order: 1,
} as const;

export const USER_FILTER_NON_SUPER_ADMIN = {
  isSuperAdmin: { $ne: true },
} as const;

export const USER_SORT_OPTIONS = {
  name: 1,
  firstName: 1,
  username: 1,
} as const;

export const PERMISSION_TYPE_ACTION = "ACTION" as const;
export const PERMISSION_TYPE_SUBMODULE = "SUBMODULE" as const;
export const PERMISSION_TYPE_MODULE = "MODULE" as const;
