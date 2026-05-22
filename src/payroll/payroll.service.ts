import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Payroll, PayrollDocument } from "./schemas/payroll.schema";
import { User } from "../users/schemas/user.schema";
import {
  CreatePayrollDto,
  PayrollFiltersDto,
  PayrollStatsDto,
  UpdatePayrollStatusDto,
  PayrollStatus,
} from "./dto/payroll.dto";
import { AttendanceService } from "../attendance/attendance.service";
import { LeaveService } from "../leave/leave.service";
import * as XLSX from "xlsx";
import { UserRole } from "src/common/enum/user-role.enum";

@Injectable()
export class PayrollService {
  constructor(
    @InjectModel(Payroll.name) private payrollModel: Model<PayrollDocument>,
    @InjectModel(User.name) private userModel: Model<User>,
    private readonly attendanceService: AttendanceService,
    private readonly leaveService: LeaveService,
  ) {}

  // Calculate pro-rated salary based on business rules
  private calculateProRatedSalary(
    monthlySalary: number,
    daysWorked: number,
    workingDaysInMonth: number,
  ): number {
    if (workingDaysInMonth <= 0) return 0;
    const proRated = (monthlySalary * daysWorked) / workingDaysInMonth;
    return Math.round(proRated * 100) / 100; // Round to 2 decimal places
  }

  // Calculate PF deduction amount
  private calculatePFDeduction(
    proRatedSalary: number,
    pfPercentage: number,
  ): number {
    const pfAmount = (proRatedSalary * pfPercentage) / 100;
    return Math.round(pfAmount * 100) / 100;
  }

  // Calculate TDS deduction
  private calculateTDSDeduction(
    proRatedSalary: number,
    pfDeduction: number,
    professionalTax: number,
    deductions: number,
    bonuses: number,
    tdsPercentage: number,
  ): number {
    const taxableBase =
      proRatedSalary - pfDeduction - professionalTax - deductions + bonuses;
    const taxableAmount = Math.max(taxableBase, 0);
    const tdsAmount = (taxableAmount * tdsPercentage) / 100;
    return Math.round(tdsAmount * 100) / 100;
  }

  // Calculate amount payable
  private calculateAmountPayable(
    proRatedSalary: number,
    pfDeduction: number,
    professionalTax: number,
    deductions: number,
    tdsDeduction: number,
    bonuses: number,
  ): number {
    const amountPayable =
      proRatedSalary -
      pfDeduction -
      professionalTax -
      deductions -
      tdsDeduction +
      bonuses;
    return Math.round(Math.max(amountPayable, 0) * 100) / 100;
  }

  // Calculate final amount based on status
  private calculateFinalAmount(
    amountPayable: number,
    status: PayrollStatus,
  ): number {
    return status === PayrollStatus.PAID ? 0 : amountPayable;
  }

  // Generate payroll for all employees for a given month
  async generatePayroll(filters: PayrollFiltersDto): Promise<any> {
    const { month, year } = filters;

    if (!month || !year) {
      throw new BadRequestException("Month and year are required");
    }

    // Get all active employees
    const employees = await this.userModel
      .find({
        role: { $nin: [UserRole.SUPER_ADMIN] },
        status: "active",
      })
      .exec();

    const payrollRecords = [];

    for (const employee of employees) {
      // Skip if employee doesn't have required fields
      if (!employee.employeeId) continue;

      // Get working days for the month (you might want to calculate this based on attendance)
      const workingDaysInMonth = this.getWorkingDaysInMonth(
        year,
        parseInt(month.split("-")[1]),
      );
      const daysWorked = await this.getDaysWorked(employee.employeeId, month); // This would need attendance data

      // Use salary breakup if available, otherwise use employee-specific components
      const salaryBreakup = employee.salaryBreakup;

      if (salaryBreakup) {
        // Calculate monthly salary from yearly salary breakup
        const yearlyCTC =
          salaryBreakup.ctc ||
          salaryBreakup.basic +
            salaryBreakup.houseRentAllowance +
            salaryBreakup.specialAllowance +
            salaryBreakup.conveyanceAllowance +
            salaryBreakup.foodVoucher +
            salaryBreakup.variablePay;

        const monthlySalary = yearlyCTC / 12;

        // Calculate pro-rated salary based on monthly salary from breakup
        const proRatedSalary = this.calculateProRatedSalary(
          monthlySalary,
          daysWorked,
          workingDaysInMonth,
        );

        // Use PF amount directly from salary breakup (monthly value)
        const pfAmount = salaryBreakup.providentFund / 12; // Convert yearly PF to monthly
        const pfPercentage = 0; // We'll use the exact amount, not percentage

        // Use the exact PF amount from salary breakup
        const pfDeductionAmount = pfAmount;

        // Convert professional tax from yearly to monthly
        const professionalTax = salaryBreakup.professionalTax
          ? salaryBreakup.professionalTax / 12
          : employee.professionalTax || 200;

        // Use salary breakup components (monthly values)
        const houseRentAllowance = salaryBreakup.houseRentAllowance / 12;
        const conveyanceAllowance = salaryBreakup.conveyanceAllowance / 12;
        const specialAllowance = salaryBreakup.specialAllowance / 12;
        const foodVoucher = salaryBreakup.foodVoucher / 12;
        const variablePay = salaryBreakup.variablePay / 12;

        // Calculate bonuses from variable pay
        const bonuses = variablePay;
        const deductions = foodVoucher; // Food voucher is a deduction as per salary breakup

        // Calculate TDS based on salary breakup
        const tdsPercentage = employee.tdsPercentage || 10;
        const tdsDeductionAmount = this.calculateTDSDeduction(
          proRatedSalary,
          pfDeductionAmount,
          professionalTax,
          deductions,
          bonuses,
          tdsPercentage,
        );

        // Calculate amount payable using salary breakup
        const amountPayable = this.calculateAmountPayable(
          proRatedSalary,
          pfDeductionAmount,
          professionalTax,
          deductions,
          tdsDeductionAmount,
          bonuses,
        );

        // Create payroll record with salary breakup data
        const payrollData: CreatePayrollDto = {
          employeeId: employee.employeeId,
          employeeName:
            `${employee.firstName || ""} ${employee.lastName || ""}`.trim() ||
            employee.username,
          monthlySalary: monthlySalary,
          workingDaysInMonth,
          daysWorked,
          proRatedSalary,
          pfDeductionPercentage: pfPercentage,
          pfDeductionAmount,
          professionalTax,
          houseRentAllowance,
          conveyanceAllowance,
          specialAllowance,
          foodVoucher,
          variablePay,
          bonuses,
          deductions,
          tdsPercentage,
          tdsDeductionAmount,
          amountPayable,
          status: PayrollStatus.UNPAID,
          finalAmount: amountPayable,
          month,
          year,
          department: employee.department,
          position: employee.position,
        };

        // Save or update payroll record
        const existingRecord = await this.payrollModel.findOne({
          employeeId: employee.employeeId,
          month,
          year,
        });

        if (existingRecord) {
          Object.assign(existingRecord, payrollData);
          payrollRecords.push(await existingRecord.save());
        } else {
          const newRecord = new this.payrollModel(payrollData);
          payrollRecords.push(await newRecord.save());
        }
      } else {
        // Use employee-specific salary components (existing logic)
        const monthlySalary = employee.salary || 0;

        // Calculate pro-rated salary
        const proRatedSalary = this.calculateProRatedSalary(
          monthlySalary,
          daysWorked,
          workingDaysInMonth,
        );

        const pfPercentage = employee.pfPercentage || 12;
        const pfDeductionAmount = this.calculatePFDeduction(
          proRatedSalary,
          pfPercentage,
        );

        const professionalTax = employee.professionalTax || 200;

        const houseRentAllowance = employee.houseRentAllowance || 0;
        const transportAllowance = employee.transportAllowance || 0;
        const medicalAllowance = employee.medicalAllowance || 0;
        const specialAllowance = employee.specialAllowance || 0;
        const performanceBonus = employee.performanceBonus || 0;
        const otherAllowances = employee.otherAllowances || 0;

        const bonuses = performanceBonus + otherAllowances;
        const deductions = 0;

        const tdsPercentage = employee.tdsPercentage || 10;
        const tdsDeductionAmount = this.calculateTDSDeduction(
          proRatedSalary,
          pfDeductionAmount,
          professionalTax,
          deductions,
          bonuses,
          tdsPercentage,
        );

        const amountPayable = this.calculateAmountPayable(
          proRatedSalary,
          pfDeductionAmount,
          professionalTax,
          deductions,
          tdsDeductionAmount,
          bonuses,
        );

        const payrollData: CreatePayrollDto = {
          employeeId: employee.employeeId,
          employeeName:
            `${employee.firstName || ""} ${employee.lastName || ""}`.trim() ||
            employee.username,
          monthlySalary: monthlySalary,
          workingDaysInMonth,
          daysWorked,
          proRatedSalary,
          pfDeductionPercentage: pfPercentage,
          pfDeductionAmount,
          professionalTax,
          houseRentAllowance,
          transportAllowance,
          medicalAllowance,
          specialAllowance,
          performanceBonus,
          otherAllowances,
          bonuses,
          deductions,
          tdsPercentage,
          tdsDeductionAmount,
          amountPayable,
          status: PayrollStatus.UNPAID,
          finalAmount: amountPayable,
          month,
          year,
          department: employee.department,
          position: employee.position,
        };

        // Save or update payroll record
        const existingRecord = await this.payrollModel.findOne({
          employeeId: employee.employeeId,
          month,
          year,
        });

        if (existingRecord) {
          Object.assign(existingRecord, payrollData);
          payrollRecords.push(await existingRecord.save());
        } else {
          const newRecord = new this.payrollModel(payrollData);
          payrollRecords.push(await newRecord.save());
        }
      }
    }

    return {
      message: `Payroll generated for ${payrollRecords.length} employees`,
      count: payrollRecords.length,
      month,
      year,
    };
  }

  // Get payroll records with filters
  async getPayrollRecords(filters: PayrollFiltersDto): Promise<Payroll[]> {
    const query: any = {};

    if (filters.month) query.month = filters.month;
    if (filters.year) query.year = filters.year;
    if (filters.department) query.department = filters.department;
    if (filters.status) query.status = filters.status;
    if (filters.employeeId) query.employeeId = filters.employeeId;

    return await this.payrollModel.find(query).sort({ createdAt: -1 }).exec();
  }

  // Get payroll statistics
  async getPayrollStats(filters: PayrollStatsDto): Promise<any> {
    const query: any = {};

    if (filters.month) query.month = filters.month;
    if (filters.year) query.year = filters.year;
    if (filters.department) query.department = filters.department;
    if (filters.status) query.status = filters.status;

    const records = await this.payrollModel.find(query).exec();

    const totalEmployees = records.length;
    const totalPaid = records.filter(
      (r) => r.status === PayrollStatus.PAID,
    ).length;
    const totalUnpaid = records.filter(
      (r) => r.status === PayrollStatus.UNPAID,
    ).length;
    const totalAmount = records.reduce((sum, r) => sum + r.amountPayable, 0);
    const totalPaidAmount = records
      .filter((r) => r.status === PayrollStatus.PAID)
      .reduce((sum, r) => sum + r.amountPayable, 0);
    const totalUnpaidAmount = records
      .filter((r) => r.status === PayrollStatus.UNPAID)
      .reduce((sum, r) => sum + r.amountPayable, 0);
    const averageSalary = totalEmployees > 0 ? totalAmount / totalEmployees : 0;

    return {
      totalEmployees,
      totalPaid,
      totalUnpaid,
      totalAmount: Math.round(totalAmount * 100) / 100,
      totalPaidAmount: Math.round(totalPaidAmount * 100) / 100,
      totalUnpaidAmount: Math.round(totalUnpaidAmount * 100) / 100,
      averageSalary: Math.round(averageSalary * 100) / 100,
    };
  }

  // Export payroll to Excel
  async exportPayroll(filters: PayrollFiltersDto): Promise<Buffer> {
    const records = await this.getPayrollRecords(filters);

    // Transform records for Excel export
    const exportData = records.map((record) => ({
      "Employee Name": record.employeeName,
      "Employee ID": record.employeeId,
      Department: record.department || "",
      Position: record.position || "",
      "Monthly Salary (₹)": record.monthlySalary,
      "Working Days in Month": record.workingDaysInMonth,
      "Days Worked": record.daysWorked,
      "Pro-Rated Salary (₹)": record.proRatedSalary || 0,
      "PF Deduction (%)": record.pfDeductionPercentage,
      "PF Deduction (₹)": record.pfDeductionAmount,
      "Professional Tax": record.professionalTax,
      "House Rent Allowance (₹)": record.houseRentAllowance || 0,
      "Transport Allowance (₹)": record.transportAllowance || 0,
      "Medical Allowance (₹)": record.medicalAllowance || 0,
      "Special Allowance (₹)": record.specialAllowance || 0,
      "Conveyance Allowance (₹)": record.conveyanceAllowance || 0,
      "Food Voucher (₹)": record.foodVoucher || 0,
      "Variable Pay (₹)": record.variablePay || 0,
      "Performance Bonus (₹)": record.performanceBonus || 0,
      "Other Allowances (₹)": record.otherAllowances || 0,
      "Bonuses (₹)": record.bonuses,
      "Deductions (₹)": record.deductions,
      "TDS (%)": record.tdsPercentage,
      "TDS Deduction (₹)": record.tdsDeductionAmount,
      "Amount Payable (₹)": record.amountPayable,
      "Payment Date": record.paymentDate || "",
      "Status (Paid/Unpaid)": record.status,
      "Final Amount": record.finalAmount,
    }));

    // Create workbook and worksheet
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(exportData);

    // Add worksheet to workbook
    XLSX.utils.book_append_sheet(workbook, worksheet, "Payroll");

    // Generate buffer
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
    return buffer;
  }

  // Update payroll status
  async updatePayrollStatus(
    id: string,
    updateStatusDto: UpdatePayrollStatusDto,
  ): Promise<Payroll> {
    const record = await this.payrollModel.findById(id);
    if (!record) {
      throw new NotFoundException("Payroll record not found");
    }

    record.status = updateStatusDto.status;
    record.finalAmount = this.calculateFinalAmount(
      record.amountPayable,
      updateStatusDto.status,
    );

    if (updateStatusDto.status === PayrollStatus.PAID) {
      record.paymentDate = new Date().toISOString();
    }

    return await record.save();
  }

  // Migrate existing payroll records to new status values
  async migratePayrollStatuses(): Promise<any> {
    const result = await this.payrollModel.updateMany(
      { status: { $in: ["draft", "processed", "cancelled"] } },
      { $set: { status: PayrollStatus.UNPAID } },
    );

    return {
      message: `Migrated ${result.modifiedCount} payroll records to new status values`,
      modifiedCount: result.modifiedCount,
    };
  }

  // Helper methods
  private getWorkingDaysInMonth(year: number, month: number): number {
    const daysInMonth = new Date(year, month, 0).getDate();
    let workingDays = 0;

    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(year, month - 1, day);
      const dayOfWeek = date.getDay();
      // Exclude weekends (0 = Sunday, 6 = Saturday)
      if (dayOfWeek !== 0 && dayOfWeek !== 6) {
        workingDays++;
      }
    }

    return workingDays;
  }

  private async getDaysWorked(
    employeeId: string,
    month: string,
  ): Promise<number> {
    try {
      const [year, monthNum] = month.split("-");
      const startDate = new Date(parseInt(year), parseInt(monthNum) - 1, 1);
      const endDate = new Date(parseInt(year), parseInt(monthNum), 0); // Last day of month

      // First, get the user ID from the employee ID
      const employee = await this.userModel.findOne({ employeeId: employeeId });
      if (!employee) {
        console.error(`Employee not found for employeeId: ${employeeId}`);
        return 0;
      }

      // Get attendance data for the employee for the specified month
      const attendanceReport = await this.attendanceService.getAttendanceReport(
        {
          userId: employee._id.toString(),
          startDate: startDate.toISOString().split("T")[0], // Format as YYYY-MM-DD
          endDate: endDate.toISOString().split("T")[0], // Format as YYYY-MM-DD
        },
      );

      // Extract attendance records from the user-centric response
      // The response now has users array where each user has their attendance data embedded
      const userData = attendanceReport.users?.[0];
      const attendanceData = userData?.attendanceRecords || [];

      // Get approved leave requests for this employee in this month
      const leaveResponse = await this.leaveService.findLeaveRequestsByUserId(
        employee._id.toString(),
      );
      const leaveRequests = Array.isArray(leaveResponse)
        ? leaveResponse
        : leaveResponse?.data || [];
      const approvedLeaves = leaveRequests.filter(
        (leave) =>
          leave.status === "approved" &&
          new Date(leave.startDate) <= endDate &&
          new Date(leave.endDate) >= startDate,
      );

      let daysWorked = 0;

      for (const attendance of attendanceData) {
        if (attendance.status === "present" || attendance.status === "late") {
          // Full day
          daysWorked += 1;
        } else if (attendance.status === "half_day") {
          // Half day
          daysWorked += 0.5;
        } else if (attendance.status === "leave") {
          // Check if this is a paid leave (EL/SL/WFH) or unpaid leave (LWP)
          const attendanceDate = new Date(attendance.date);
          const isPaidLeave = approvedLeaves.some((leave) => {
            const leaveStart = new Date(leave.startDate);
            const leaveEnd = new Date(leave.endDate);
            return (
              attendanceDate >= leaveStart &&
              attendanceDate <= leaveEnd &&
              ["earned", "sick", "wfh"].includes(leave.leaveType)
            );
          });

          if (isPaidLeave) {
            // Paid leaves (EL/SL/WFH) count as worked days for salary calculation
            daysWorked += 1;
          }
          // LWP days are not counted as worked days (default behavior)
        }
        // Absent days are not counted as worked days
      }

      return daysWorked;
    } catch (error) {
      console.error(
        `Error getting attendance for employee ${employeeId}:`,
        error,
      );
      // Fallback to working days calculation if attendance data is not available
      const [year, monthNum] = month.split("-");
      const workingDays = this.getWorkingDaysInMonth(
        parseInt(year),
        parseInt(monthNum),
      );
      // Return 80% of working days as fallback
      return Math.round(workingDays * 0.8);
    }
  }
}
