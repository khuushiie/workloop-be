import { Request } from 'express';

export interface IAuthenticatedRequest {
  user: {
    sub: string;
    workEmail: string;
    role: string;
    /** null for SuperAdmin / platform users */
    organizationId: string | null;
    name?: string;
    firstName?: string;
    lastName?: string;
  };
}

/**
 * Extended Express Request with authenticated user from JWT
 * The user object contains the JWT payload fields
 */
export interface AuthenticatedRequest extends Request {
  user: {
    sub: string;
    workEmail: string;
    role: string;
    organizationId: string | null;
  };
}
