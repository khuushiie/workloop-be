import { Document } from "mongoose";

export type RoleValue = "Admin" | "HR" | "Employee" | "Manager";

export interface IUser extends Document {
  id: string;
  username: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  workEmail: string;
  password: string;
  role: RoleValue;
  department: string;
  isSuperAdmin: boolean;
  joinDate: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IUserResponse {
  id: string;
  username: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  workEmail: string;
  role: RoleValue;
  department: string;
  isSuperAdmin: boolean;
  joinDate: string;
  employeeId?: string;
  status?: string;
}
