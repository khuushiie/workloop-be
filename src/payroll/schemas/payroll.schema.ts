import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";
import { PayrollStatus } from "../dto/payroll.dto";

export type PayrollDocument = Payroll & Document;

@Schema({ timestamps: true })
export class Payroll {
  @Prop({ required: true })
  employeeId: string;

  @Prop({ required: true })
  employeeName: string;

  @Prop({ required: true })
  monthlySalary: number;

  @Prop({ required: true })
  workingDaysInMonth: number;

  @Prop({ required: true })
  daysWorked: number;

  @Prop()
  proRatedSalary?: number;

  @Prop({ required: true, default: 12 }) // Default PF percentage
  pfDeductionPercentage: number;

  @Prop({ required: true })
  pfDeductionAmount: number;

  @Prop({ required: true, default: 200 }) // Professional Tax
  professionalTax: number;

  @Prop({ default: 0 })
  bonuses: number;

  @Prop({ default: 0 })
  deductions: number;

  // Variable CTC Components
  @Prop({ default: 0 })
  houseRentAllowance: number;

  @Prop({ default: 0 })
  transportAllowance: number;

  @Prop({ default: 0 })
  medicalAllowance: number;

  @Prop({ default: 0 })
  specialAllowance: number;

  @Prop({ default: 0 })
  conveyanceAllowance: number;

  @Prop({ default: 0 })
  performanceBonus: number;

  @Prop({ default: 0 })
  otherAllowances: number;

  @Prop({ default: 0 })
  foodVoucher: number;

  @Prop({ default: 0 })
  variablePay: number;

  @Prop({ required: true, default: 10 }) // TDS percentage
  tdsPercentage: number;

  @Prop({ required: true })
  tdsDeductionAmount: number;

  @Prop({ required: true })
  amountPayable: number;

  @Prop()
  paymentDate?: string;

  @Prop({
    required: true,
    enum: Object.values(PayrollStatus),
    default: PayrollStatus.UNPAID,
  })
  status: PayrollStatus;

  @Prop({ required: true })
  finalAmount: number;

  @Prop({ required: true })
  month: string; // Format: "YYYY-MM"

  @Prop({ required: true })
  year: number;

  @Prop()
  department?: string;

  @Prop()
  position?: string;
}

export const PayrollSchema = SchemaFactory.createForClass(Payroll);
