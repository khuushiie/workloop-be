import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY_V2 = 'permissions_v2';

/**
 * Require permission(s) for route access.
 * Use PermissionCodeV2 from v2/common/constants for type-safe codes.
 * @example @RequirePermissionV2(PermissionCodeV2.MY_ATTENDANCE_VIEW)
 * @example @RequirePermissionV2(PermissionCodeV2.ACCESS_RIGHT_VIEW, PermissionCodeV2.ACCESS_RIGHT_MANAGE)
 */
export const RequirePermissionV2 = (...permissions: string[]): ReturnType<typeof SetMetadata> =>
  SetMetadata(PERMISSIONS_KEY_V2, permissions);
