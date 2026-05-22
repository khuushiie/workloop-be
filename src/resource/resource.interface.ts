import { Types } from 'mongoose';
 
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
 
export interface ProjectTeamData {
  name: string;
  capacity: number;
  currentTotalAllocation: number;
  roles: string[];
  teamDetails: {
    role: string;
    percentage: number;
    userId: Types.ObjectId;
    fullName: string;
  }[];
}
 
export interface RoleHeatmap {
  projectName: string;
  [roleName: string]: string | number;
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
 
export type FilterResponse = FilterItem[] | PaginatedFilterResponse;