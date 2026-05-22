import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Schema as MongooseSchema } from "mongoose";

// Address schema
@Schema()
export class Address {
  @Prop({ required: false })
  street: string;

  @Prop({ required: false })
  city: string;

  @Prop({ required: false })
  state: string;

  @Prop({ required: false })
  zipCode: string;

  @Prop({ required: false })
  country: string;
}

// Emergency Contact schema
@Schema()
export class EmergencyContact {
  @Prop({ required: false })
  name: string;

  @Prop({ required: false })
  relationship: string;

  @Prop({ required: false })
  phone: string;
}

// Bank Details schema
@Schema()
export class BankDetails {
  @Prop({ required: false })
  accountHolderName: string;

  @Prop({ required: false })
  accountNumber: string;

  @Prop({ required: false })
  ifscCode: string;

  @Prop({ required: false })
  branchName: string;

  @Prop({ required: false })
  bankName: string;
}

export type UserDocument = User & Document;

@Schema({ timestamps: true })
export class User {
  // Authentication fields
  @Prop({ required: true, unique: true })
  username: string;

  @Prop()
  profilePic?: string;

  @Prop({ required: false, unique: true, sparse: true })
  email?: string;

  @Prop({ required: true, unique: true })
  workEmail: string;

  @Prop({ required: true })
  password: string;

  @Prop({
    required: true,
    enum: ["Admin", "HR", "Employee", "Manager"],
  })
  role: "Admin" | "HR" | "Employee" | "Manager";

  @Prop({ default: false })
  isSuperAdmin: boolean;

  // RBAC: single role per user (business role template)
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: "Role", required: false })
  roleId?: string;

  @Prop({ required: true })
  joinDate: string;

  @Prop({ default: true })
  isFirstLogin: boolean;

  // Employee fields (for users with role='user')
  @Prop({ unique: true, sparse: true })
  employeeId?: string;

  @Prop()
  firstName?: string;

  @Prop()
  lastName?: string;

  @Prop()
  name?: string;

  @Prop()
  phone?: string;

  @Prop()
  gender?: string;

  @Prop()
  bloodGroup?: string;

  @Prop()
  uanNumber?: string;

  @Prop()
  dob?: string;

  @Prop({ required: false })
  aadharCardNo?: string;

  @Prop({ required: false })
  panCardNo?: string;

  @Prop()
  department?: string;

  @Prop()
  position?: string;

  @Prop()
  salary?: number;

  // Salary Components
  @Prop({ default: 12 })
  pfPercentage?: number;

  @Prop({ default: 200 })
  professionalTax?: number;

  @Prop({ default: 10 })
  tdsPercentage?: number;

  // Variable CTC Components
  @Prop({ default: 0 })
  houseRentAllowance?: number;

  @Prop({ default: 0 })
  transportAllowance?: number;

  @Prop({ default: 0 })
  medicalAllowance?: number;

  @Prop({ default: 0 })
  specialAllowance?: number;

  @Prop({ default: 0 })
  performanceBonus?: number;

  @Prop({ default: 0 })
  otherAllowances?: number;

  // Salary Breakup
  @Prop({ type: Object })
  salaryBreakup?: {
    basic: number;
    houseRentAllowance: number;
    specialAllowance: number;
    conveyanceAllowance: number;
    providentFund: number;
    professionalTax: number;
    foodVoucher: number;
    variablePay: number;
    onTargetEarning: number;
    ctc: number;
  };

  @Prop({
    enum: [
      "permanent",
      "contract",
      "intern",
      "trainee",
      "part-time",
      "consultant",
    ],
  })
  employmentType?:
    | "permanent"
    | "contract"
    | "intern"
    | "trainee"
    | "part-time"
    | "consultant";

  @Prop({ default: "active" })
  status?: string;

  @Prop({ required: false })
  deactivatedAt?: Date;

  @Prop({ required: false })
  terminatedAt?: Date;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: "User" })
  reportingManager?: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: "User" })
  functionalManager?: string;

  @Prop({ type: Address })
  address?: Address;

  @Prop({ type: EmergencyContact })
  emergencyContact?: EmergencyContact;

  @Prop({ type: BankDetails })
  bankDetails?: BankDetails;

  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: "Education" }] })
  educationDetails?: MongooseSchema.Types.ObjectId[];

  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: "Employment" }] })
  previousEmployments?: MongooseSchema.Types.ObjectId[];
}

export const UserSchema = SchemaFactory.createForClass(User);
