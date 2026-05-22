import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  LeaveRequest,
  LeaveRequestDocument,
} from "./schemas/leave-request.schema";
import {
  LeaveCredit,
  LeaveCreditDocument,
} from "./schemas/leave-credit.schema";
import { LeaveDebit, LeaveDebitDocument } from "./schemas/leave-debit.schema";
import { User, UserDocument } from "../users/schemas/user.schema";

export interface LeaveBalanceData {
  userId: string;
  userName: string;
  employeeId: string;
  department: string;
  position: string;
  manager: string;
  joinDate: string;
  earned: {
    allocated: number;
    used: number;
    balance: number;
  };
  sick: {
    allocated: number;
    used: number;
    balance: number;
  };
  lwp: {
    used: number;
  };
  wfh: {
    used: number;
  };
  flexi_weekend: {
    allocated: number;
    used: number;
    balance: number;
  };
  totalAllocated: number;
  totalUsed: number;
  totalBalance: number;
}

export interface LeaveBalanceReportFilters {
  department?: string;
  userId?: string;
  year?: number;
  month?: number;
}

@Injectable()
export class LeaveBalanceReportService {
  constructor(
    @InjectModel(LeaveRequest.name)
    private leaveRequestModel: Model<LeaveRequestDocument>,
    @InjectModel(LeaveCredit.name)
    private leaveCreditModel: Model<LeaveCreditDocument>,
    @InjectModel(LeaveDebit.name)
    private leaveDebitModel: Model<LeaveDebitDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
  ) {}

  async getLeaveBalanceReport(filters: LeaveBalanceReportFilters = {}) {
    const year = filters.year || new Date().getFullYear();

    // Get all active employees excluding Admin department
    const employeeQuery: any = { status: "active" };

    // Exclude Admin department unless specifically requested
    if (filters.department) {
      employeeQuery.department = filters.department;
    } else {
      employeeQuery.department = { $ne: "Admin" };
    }

    if (filters.userId) {
      employeeQuery._id = filters.userId;
    }

    const employees = await this.userModel
      .find(employeeQuery)
      .select(
        "_id firstName lastName employeeId department position manager joinDate",
      )
      .exec();

    const leaveBalanceData: LeaveBalanceData[] = [];

    for (const employee of employees) {
      const userIdObjId = employee._id as Types.ObjectId;
      const userId = userIdObjId.toString();
      const userName =
        `${employee.firstName || ""} ${employee.lastName || ""}`.trim();

      // Get leave credits for the year
      const earnedCredits = await this.leaveCreditModel
        .find({
          userId: employee._id,
          leaveType: "earned",
          year,
        })
        .exec();

      const sickCredits = await this.leaveCreditModel
        .find({
          userId: employee._id,
          leaveType: "sick",
          year,
        })
        .exec();

      // Get flexi_weekend credits for current month only (monthly reset logic)
      const currentDate = new Date();
      const currentMonth = currentDate.getMonth() + 1;
      const currentYear = currentDate.getFullYear();

      const flexiWeekendCredits = await this.leaveCreditModel
        .find({
          userId: employee._id,
          leaveType: "flexi_weekend",
          month: currentMonth,
          year: currentYear,
        })
        .exec();

      // Get manual debits to adjust allocated balances (admin debits)
      const earnedDebits = await this.leaveDebitModel
        .find({
          userId: employee._id,
          leaveType: "earned",
          year,
        })
        .exec();

      const sickDebits = await this.leaveDebitModel
        .find({
          userId: employee._id,
          leaveType: "sick",
          year,
        })
        .exec();

      const flexiWeekendDebits = await this.leaveDebitModel
        .find({
          userId: employee._id,
          leaveType: "flexi_weekend",
          month: currentMonth,
          year: currentYear,
        })
        .exec();

      // Calculate allocated leaves
      const earnedAllocatedRaw = earnedCredits.reduce(
        (sum, credit) => sum + credit.credited,
        0,
      );
      const sickAllocatedRaw = sickCredits.reduce(
        (sum, credit) => sum + credit.credited,
        0,
      );
      const flexiWeekendAllocatedRaw = flexiWeekendCredits.reduce(
        (sum, credit) => sum + credit.credited,
        0,
      );

      const earnedDebited = earnedDebits.reduce(
        (sum, debit) => sum + debit.Debited,
        0,
      );
      const sickDebited = sickDebits.reduce(
        (sum, debit) => sum + debit.Debited,
        0,
      );
      const flexiWeekendDebited = flexiWeekendDebits.reduce(
        (sum, debit) => sum + debit.Debited,
        0,
      );

      // Net allocated after considering manual debits
      const earnedAllocated = earnedAllocatedRaw - earnedDebited;
      const sickAllocated = sickAllocatedRaw - sickDebited;
      const flexiWeekendAllocated =
        flexiWeekendAllocatedRaw - flexiWeekendDebited;

      const leaveQuery: any = {
        $or: [
          { userId: userId },
          { userId: userIdObjId },
          { userId: userIdObjId.toHexString() },
        ],
        status: "approved",
      };

      if (filters.month) {
        const startDate = new Date(year, filters.month - 1, 1);
        const endDate = new Date(year, filters.month, 0);
        leaveQuery.startDate = { $gte: startDate.toISOString().split("T")[0] };
        leaveQuery.endDate = { $lte: endDate.toISOString().split("T")[0] };
      } else {
        leaveQuery.startDate = { $gte: `${year}-01-01` };
        leaveQuery.endDate = { $lte: `${year}-12-31` };
      }

      const usedLeaves = await this.leaveRequestModel.find(leaveQuery).exec();

      // Calculate used leaves by type
      const earnedUsed = usedLeaves
        .filter((leave) => leave.leaveType === "earned")
        .reduce((sum, leave) => sum + leave.days, 0);

      const sickUsed = usedLeaves
        .filter((leave) => leave.leaveType === "sick")
        .reduce((sum, leave) => sum + leave.days, 0);

      const lwpUsed = usedLeaves
        .filter((leave) => leave.leaveType === "lwp")
        .reduce((sum, leave) => sum + leave.days, 0);

      const wfhUsed = usedLeaves
        .filter((leave) => leave.leaveType === "wfh")
        .reduce((sum, leave) => sum + leave.days, 0);

      // For flexi_weekend, only count used leaves from current month
      const flexiWeekendUsed = usedLeaves
        .filter((leave) => {
          if (leave.leaveType !== "flexi_weekend") return false;
          const leaveDate = new Date(leave.startDate);
          return (
            leaveDate.getMonth() + 1 === currentMonth &&
            leaveDate.getFullYear() === currentYear
          );
        })
        .reduce((sum, leave) => sum + leave.days, 0);

      // Calculate balances
      const earnedBalance = earnedAllocated - earnedUsed;
      const sickBalance = sickAllocated - sickUsed;
      const flexiWeekendBalance = flexiWeekendAllocated - flexiWeekendUsed;
      const totalAllocated =
        earnedAllocated + sickAllocated + flexiWeekendAllocated;
      const totalUsed =
        earnedUsed + sickUsed + lwpUsed + wfhUsed + flexiWeekendUsed;
      const totalBalance = earnedBalance + sickBalance + flexiWeekendBalance;

      leaveBalanceData.push({
        userId,
        userName,
        employeeId: employee.employeeId,
        department: employee.department,
        position: employee.position,
        manager: employee.reportingManager,
        joinDate: employee.joinDate,
        earned: {
          allocated: earnedAllocated,
          used: earnedUsed,
          balance: earnedBalance,
        },
        sick: {
          allocated: sickAllocated,
          used: sickUsed,
          balance: sickBalance,
        },
        lwp: {
          used: lwpUsed,
        },
        wfh: {
          used: wfhUsed,
        },
        flexi_weekend: {
          allocated: flexiWeekendAllocated,
          used: flexiWeekendUsed,
          balance: flexiWeekendBalance,
        },
        totalAllocated,
        totalUsed,
        totalBalance,
      });
    }

    // Calculate summary statistics
    const summary = {
      totalEmployees: leaveBalanceData.length,
      totalEarnedAllocated: leaveBalanceData.reduce(
        (sum, emp) => sum + emp.earned.allocated,
        0,
      ),
      totalSickAllocated: leaveBalanceData.reduce(
        (sum, emp) => sum + emp.sick.allocated,
        0,
      ),
      totalEarnedUsed: leaveBalanceData.reduce(
        (sum, emp) => sum + emp.earned.used,
        0,
      ),
      totalSickUsed: leaveBalanceData.reduce(
        (sum, emp) => sum + emp.sick.used,
        0,
      ),
      totalLWPUsed: leaveBalanceData.reduce(
        (sum, emp) => sum + emp.lwp.used,
        0,
      ),
      totalWFHUsed: leaveBalanceData.reduce(
        (sum, emp) => sum + emp.wfh.used,
        0,
      ),
      totalBalance: leaveBalanceData.reduce(
        (sum, emp) => sum + emp.totalBalance,
        0,
      ),
      employeesWithZeroBalance: leaveBalanceData.filter(
        (emp) => emp.totalBalance <= 0,
      ).length,
      employeesWithExcessLWP: leaveBalanceData.filter((emp) => emp.lwp.used > 5)
        .length, // More than 5 LWP days
    };

    return {
      filters: {
        year,
        month: filters.month,
        department: filters.department,
      },
      summary,
      employees: leaveBalanceData,
      reportGeneratedAt: new Date().toISOString(),
    };
  }

  async getDepartmentWiseBalanceSummary(
    year: number = new Date().getFullYear(),
  ) {
    const employees = await this.userModel
      .find({
        status: "active",
        department: { $ne: "Admin" },
      })
      .select("_id department")
      .exec();

    const departmentStats: { [key: string]: any } = {};

    for (const employee of employees) {
      const dept = employee.department;
      if (!departmentStats[dept]) {
        departmentStats[dept] = {
          department: dept,
          employeeCount: 0,
          totalEarnedAllocated: 0,
          totalSickAllocated: 0,
          totalEarnedUsed: 0,
          totalSickUsed: 0,
          totalLWPUsed: 0,
          totalWFHUsed: 0,
          totalBalance: 0,
        };
      }

      departmentStats[dept].employeeCount++;

      // Get this employee's data
      const employeeData = await this.getLeaveBalanceReport({
        userId: employee._id.toString(),
        year,
      });

      if (employeeData.employees.length > 0) {
        const empData = employeeData.employees[0];
        departmentStats[dept].totalEarnedAllocated += empData.earned.allocated;
        departmentStats[dept].totalSickAllocated += empData.sick.allocated;
        departmentStats[dept].totalEarnedUsed += empData.earned.used;
        departmentStats[dept].totalSickUsed += empData.sick.used;
        departmentStats[dept].totalLWPUsed += empData.lwp.used;
        departmentStats[dept].totalWFHUsed += empData.wfh.used;
        departmentStats[dept].totalBalance += empData.totalBalance;
      }
    }

    return {
      year,
      departments: Object.values(departmentStats),
      reportGeneratedAt: new Date().toISOString(),
    };
  }

  async getLeaveUtilizationTrends(year: number = new Date().getFullYear()) {
    const monthlyData = [];

    for (let month = 1; month <= 12; month++) {
      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month, 0);

      const monthlyLeaves = await this.leaveRequestModel
        .find({
          status: "approved",
          startDate: { $gte: startDate.toISOString().split("T")[0] },
          endDate: { $lte: endDate.toISOString().split("T")[0] },
        })
        .exec();

      const monthStats = {
        month,
        monthName: startDate.toLocaleString("default", { month: "long" }),
        earnedLeaves: monthlyLeaves
          .filter((l) => l.leaveType === "earned")
          .reduce((sum, l) => sum + l.days, 0),
        sickLeaves: monthlyLeaves
          .filter((l) => l.leaveType === "sick")
          .reduce((sum, l) => sum + l.days, 0),
        lwpLeaves: monthlyLeaves
          .filter((l) => l.leaveType === "lwp")
          .reduce((sum, l) => sum + l.days, 0),
        wfhLeaves: monthlyLeaves
          .filter((l) => l.leaveType === "wfh")
          .reduce((sum, l) => sum + l.days, 0),
        totalLeaves: monthlyLeaves.reduce((sum, l) => sum + l.days, 0),
        totalRequests: monthlyLeaves.length,
      };

      monthlyData.push(monthStats);
    }

    return {
      year,
      monthlyTrends: monthlyData,
      reportGeneratedAt: new Date().toISOString(),
    };
  }
}
