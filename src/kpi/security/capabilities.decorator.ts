import { SetMetadata } from "@nestjs/common";

export const CAPABILITIES_KEY = "capabilities";
export const Capabilities = (...caps: string[]) =>
  SetMetadata(CAPABILITIES_KEY, caps);
