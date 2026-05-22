import { Document } from "mongoose";

export interface IAddress {
  street: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
}

export interface IEmergencyContact {
  name: string;
  relationship: string;
  phone: string;
  dob?: string;
}

export interface IEmployee {
  id: string;
  employeeId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  department: string;
  position: string;
  joinDate: string;
  salary: number;
  employmentType:
    | "permanent"
    | "contract"
    | "intern"
    | "trainee"
    | "part-time"
    | "consultant";
  status: "active" | "inactive" | "terminated";
  manager?: string;
  address: IAddress;
  emergencyContact: IEmergencyContact;
  createdAt?: Date;
  updatedAt?: Date;
}
