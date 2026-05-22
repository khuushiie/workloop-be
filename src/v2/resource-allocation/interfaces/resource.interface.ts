import { Types } from 'mongoose';
import { MasterConfigDocumentV2 } from 'src/v2/master-config';
import { ProjectV2, ResourceAllocationV2 } from '../schemas';

export interface FilterItem {
  _id: Types.ObjectId;
  categoryName: string;
  displayName: string;
  filterCode: string;
  categoryCode: string;
  isActive: boolean;
}

export interface PaginatedFilterResponse {
  data: FilterItem[];
  pagination: {
    total: number;
    skip: number;
    limit: number;
    page: number;
    totalPages: number;
  };
}

export interface ResourceAllocationWithProfile
  extends Omit<ResourceAllocationV2, 'userId' | 'projectId'> {
  _id: Types.ObjectId;
  name: string;
  userId: {
    _id: Types.ObjectId;
    firstName?: string;
    lastName?: string | null;
  };
  projectId: {
    _id: Types.ObjectId;
    name: string;
    clientName: string;
  };
}

export interface TeamMember {
  userId: string;
  fullName: string;
  role: string;
  percentage: number;
}

export interface ProjectTeamData {
  _id: string | Types.ObjectId;
  name: string;
  capacity: number;
  currentTotalAllocation: number;
  teamDetails: TeamMember[];
}

export interface RoleUserMeta {
  name: string;
  allocation: number;
}

export interface RoleHeatmap {
  projectName: string;
  [roleName: string]: string | number | RoleUserMeta[];
}

export interface RoleAccumulator {
  count: number;
  users: RoleUserMeta[];
}

export interface StatusCount {
  _id: string;
  count: number;
}

export interface BillingStat {
  _id: boolean;
  count: number;
}
export interface BasicStats {
  domainStats: DomainStat[];
  billingStats: BillingStat[];
}

export interface DomainStat {
  _id: string;
  count: number;
}

export interface Classification {
  _id: {
    year: number;
    month: number;
    priority: string;
  };
  count: number;
}

export interface Deadline {
  _id: Types.ObjectId;
  name: string;
  startDate: Date;
  endDate: Date;
}

export interface LeanProject {
  _id: Types.ObjectId;
  name: string;
}

export interface AllocationQueryFilter {
  endDate?: { $gte: Date };
  startDate?: { $lte: Date };
  projectRole?: Types.ObjectId;
}

export interface AllocatedResourceResponse {
  projectId: string;
  allocationPercentage: number;
  userId: {
    firstName: string;
    lastName: string;
  };
}

export interface AllocationUserInfo {
  firstName: string;
  lastName: string;
  position: string;
}

export interface IMasterConfig {
  _id: Types.ObjectId;
  categoryName: string;
  categoryCode: string;
  displayName: string;
  filterCode: string;
  isActive: boolean;
  organizationId: Types.ObjectId;
}

export interface ResourceAllocationWithUser {
  _id: string | Types.ObjectId;
  userId: string;
  projectId: string;
  allocationPercentage: number;
  startDate: Date;
  endDate: Date;
  roleDisplayName: string;
  userInfo: AllocationUserInfo;
}

export interface ProjectUpdateResponse {
  success: boolean;
  data: ProjectV2;
  message: string;
}

export interface AllocationProjectInfo {
  projectName: string;
  allocationPercentage: number;
}

export interface ResourceAllocationResult {
  _id: Types.ObjectId;
  firstName: string;
  name: string;
  designation: string;
  projects: AllocationProjectInfo[];
  totalAllocationPercentage: number;
  availability: number;
}

export interface PaginatedResourceResult {
  data: ResourceAllocationResult[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface MiniUser {
  firstName: string;
  lastName: string;
}

export interface AllocationWithProject {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  projectId: Types.ObjectId;
  projectRole: string;
  allocationPercentage: number;
  startDate: Date;
  endDate: Date;
  project: {
    _id: Types.ObjectId;
    name: string;
    clientName: string;
    status: Types.ObjectId;
    endDate: Date;
    poc: Types.ObjectId;
  };
  pocInfo?: MiniUser;
  computedStatus: 'Active' | 'On-hold' | 'Completed' | 'N/A';
}

export interface ResourceAllocationDataResult {
  _id: Types.ObjectId;
  firstName: string;
  lastName: string;
  reportingManagerInfo?: MiniUser;
  allocations: AllocationWithProject[];
}

export interface IProjectInfo {
  _id: Types.ObjectId;
  name: string;
  category?: string;
  clientName?: string;
  domain?: string;
  billable: boolean;
  status: Types.ObjectId;
  endDate: Date;
}

export interface IPocInfo {
  firstName: string;
  lastName?: string;
}

export interface IResourceAllocation {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  projectId: Types.ObjectId;
  projectRole: string;
  startDate: Date;
  endDate: Date;
  allocationPercentage: number;
  grade?: string;
  project: IProjectInfo;
  pocInfo?: IPocInfo;
  computedStatus: 'Active' | 'On-hold' | 'Completed' | 'N/A';
}

export interface IResourceAllocationReport {
  _id: Types.ObjectId;
  firstName: string;
  lastName?: string;
  reportingManagerInfo?: {
    firstName: string;
    lastName?: string;
  };
  allocations: IResourceAllocation[];
}

export type FilterResponse = MasterConfigDocumentV2[] | PaginatedFilterResponse;
