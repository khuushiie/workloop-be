import { SetMetadata } from "@nestjs/common";

export const PERMISSION_KEY = "permission";

export const RequirePermission = (codes: string | string[]) =>
  SetMetadata(PERMISSION_KEY, Array.isArray(codes) ? codes : [codes]);
