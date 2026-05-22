import { Types } from 'mongoose';
import { UserRole } from '../schemas';

export interface UserFilterQuery {
  email?: string;
  workEmail?: string;
  role?: UserRole;
  isSuperAdmin?: boolean;
  /** User status: ObjectId ref to master_configs_v2 (employment_status). */
  status?: Types.ObjectId;
  roleId?: string | Types.ObjectId;
  reportingManagerId?: string | Types.ObjectId;
  functionalManagerId?: string | Types.ObjectId;
  department?: string | Types.ObjectId;
  designation?: string | Types.ObjectId;
  /** Multi-tenant: scope to organization. */
  organizationId?: string | Types.ObjectId;
}

export interface PaginationOptions {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface PopulateOptions {
  populate?: string | string[];
}
