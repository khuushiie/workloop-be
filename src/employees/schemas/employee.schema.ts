import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Schema as MongooseSchema } from "mongoose";

@Schema()
export class Address {
  @Prop({ required: true })
  street: string;

  @Prop({ required: true })
  city: string;

  @Prop({ required: true })
  state: string;

  @Prop({ required: true })
  zipCode: string;

  @Prop({ required: true })
  country: string;
}

@Schema()
export class EmergencyContact {
  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  relationship: string;

  @Prop({ required: true })
  phone: string;

  @Prop()
  dob?: string;
}

export type EmployeeDocument = Employee & Document;

@Schema({ timestamps: true })
export class Employee {
  @Prop({ required: true, unique: true })
  employeeId: string;

  @Prop()
  profilePic: string;

  @Prop({ required: true })
  firstName: string;

  @Prop()
  lastName?: string;

  @Prop({ required: false, unique: true, sparse: true })
  email?: string;

  @Prop({ required: true, unique: true })
  workEmail: string;

  @Prop({ required: true })
  phone: string;

  @Prop({ required: false })
  gender: string;

  @Prop({ required: false })
  bloodGroup: string;

  @Prop({ required: false })
  uanNumber: string;

  @Prop({ required: true })
  department: string;

  @Prop({ required: true })
  position: string;

  @Prop({ required: true })
  joinDate: string;

  @Prop({ required: false, min: 0, default: 0 })
  salary: number;

  @Prop({
    required: true,
    enum: [
      "permanent",
      "contract",
      "intern",
      "trainee",
      "part-time",
      "consultant",
    ],
  })
  employmentType:
    | "permanent"
    | "contract"
    | "intern"
    | "trainee"
    | "part-time"
    | "consultant";

  @Prop({
    required: true,
    enum: ["active", "inactive", "terminated"],
    default: "active",
  })
  status: "active" | "inactive" | "terminated";

  @Prop()
  reportingManager?: string;

  @Prop()
  functionalManager?: string;

  @Prop({ type: Address, required: true })
  address: Address;

  @Prop({ type: EmergencyContact, required: true })
  emergencyContact: EmergencyContact;
}

export const EmployeeSchema = SchemaFactory.createForClass(Employee);
