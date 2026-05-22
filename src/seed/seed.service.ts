import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import * as bcrypt from "bcryptjs";
import { User, UserDocument } from "../users/schemas/user.schema";
import {
  Employee,
  EmployeeDocument,
} from "../employees/schemas/employee.schema";
import {
  LeaveCredit,
  LeaveCreditDocument,
} from "../leave/schemas/leave-credit.schema";
import {
  FeatureFlag,
  FeatureFlagDocument,
} from "../kpi/schemas/feature-flag.schema";
import { Kpi, KpiDocument } from "../kpi/schemas/kpi.schema";

@Injectable()
export class SeedService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Employee.name) private employeeModel: Model<EmployeeDocument>,
    @InjectModel(LeaveCredit.name)
    private leaveCreditModel: Model<LeaveCreditDocument>,
    @InjectModel(FeatureFlag.name)
    private flagModel: Model<FeatureFlagDocument>,
    @InjectModel(Kpi.name)
    private kpiModel: Model<KpiDocument>,
  ) {}

  async seedDatabase() {
    try {
      // Check if data already exists
      const existingUsers = await this.userModel.countDocuments();
      if (existingUsers > 0) {
        console.log("Database already seeded. Skipping...");
        return;
      }

      console.log("Seeding database...");

      // Create admin user
      const adminPassword = await bcrypt.hash("admin123", 10);
      const adminUser = new this.userModel({
        username: "admin",
        name: "Admin User",
        email: "admin@company.com",
        password: adminPassword,
        role: "Admin",
        isSuperAdmin: true,
        department: "HR",
        joinDate: "2020-01-15",
      });
      await adminUser.save();

      // Create regular user
      const userPassword = await bcrypt.hash("user123", 10);
      const regularUser = new this.userModel({
        username: "john.doe",
        name: "John Doe",
        email: "john.doe@company.com",
        password: userPassword,
        role: "Employee",
        department: "Engineering",
        joinDate: "2022-03-10",
      });
      await regularUser.save();

      // Create sample employees
      const employees = [
        {
          employeeId: "EMP001",
          firstName: "John",
          lastName: "Doe",
          email: "john.doe@company.com",
          phone: "+1 (555) 123-4567",
          department: "Engineering",
          position: "Senior Developer",
          joinDate: "2022-03-10",
          salary: 85000,
          employmentType: "permanent" as const,
          status: "active" as const,
          manager: "Jane Smith",
          address: {
            street: "123 Main St",
            city: "New York",
            state: "NY",
            zipCode: "10001",
            country: "USA",
          },
          emergencyContact: {
            name: "Jane Doe",
            relationship: "Spouse",
            phone: "+1 (555) 987-6543",
          },
        },
        {
          employeeId: "EMP002",
          firstName: "Jane",
          lastName: "Smith",
          email: "jane.smith@company.com",
          phone: "+1 (555) 234-5678",
          department: "Marketing",
          position: "Marketing Manager",
          joinDate: "2021-08-15",
          salary: 75000,
          employmentType: "permanent" as const,
          status: "active" as const,
          manager: "Mike Johnson",
          address: {
            street: "456 Oak Ave",
            city: "Los Angeles",
            state: "CA",
            zipCode: "90210",
            country: "USA",
          },
          emergencyContact: {
            name: "Bob Smith",
            relationship: "Brother",
            phone: "+1 (555) 876-5432",
          },
        },
        {
          employeeId: "EMP003",
          firstName: "Mike",
          lastName: "Johnson",
          email: "mike.johnson@company.com",
          phone: "+1 (555) 345-6789",
          department: "Sales",
          position: "Sales Director",
          joinDate: "2020-01-20",
          salary: 95000,
          employmentType: "permanent" as const,
          status: "active" as const,
          address: {
            street: "789 Pine St",
            city: "Chicago",
            state: "IL",
            zipCode: "60601",
            country: "USA",
          },
          emergencyContact: {
            name: "Sarah Johnson",
            relationship: "Wife",
            phone: "+1 (555) 765-4321",
          },
        },
      ];

      for (const employeeData of employees) {
        const employee = new this.employeeModel(employeeData);
        await employee.save();
      }

      // Create leave credits for 2025
      const currentYear = new Date().getFullYear();
      const currentMonth = new Date().getMonth() + 1;
      const leaveCredits = [
        {
          userId: regularUser._id,
          userName: "John Doe",
          leaveType: "earned",
          credited: 21,
          creditedOn: new Date().toISOString().split("T")[0],
          month: currentMonth,
          year: currentYear,
        },
        {
          userId: adminUser._id,
          userName: "Admin User",
          leaveType: "earned",
          credited: 25,
          creditedOn: new Date().toISOString().split("T")[0],
          month: currentMonth,
          year: currentYear,
        },
        {
          userId: regularUser._id,
          userName: "John Doe",
          leaveType: "sick",
          credited: 12,
          creditedOn: new Date().toISOString().split("T")[0],
          month: currentMonth,
          year: currentYear,
        },
        {
          userId: adminUser._id,
          userName: "Admin User",
          leaveType: "sick",
          credited: 15,
          creditedOn: new Date().toISOString().split("T")[0],
          month: currentMonth,
          year: currentYear,
        },
      ];

      for (const creditData of leaveCredits) {
        const leaveCredit = new this.leaveCreditModel(creditData);
        await leaveCredit.save();
      }

      await this.flagModel.updateOne(
        { key: "kpi" },
        {
          $setOnInsert: {
            key: "kpi",
            enabled: false,
            description: "KPI module feature flag",
          },
        },
        { upsert: true },
      );

      // Seed default KPIs (idempotent) - weights total to 100 (25+20+20+15+10+5+5=100)
      const defaultKpis = [
        {
          code: "DELIVERY_EXECUTION",
          name: "Delivery & Execution",
          description:
            "Measures ability to deliver projects on time and meet deadlines",
          weight: 25,
        },
        {
          code: "QUALITY_RELIABILITY",
          name: "Quality & Reliability",
          description:
            "Assesses work quality, attention to detail, and reliability",
          weight: 20,
        },
        {
          code: "PRODUCTIVITY_EFFICIENCY",
          name: "Productivity & Efficiency",
          description: "Evaluates output efficiency and productivity metrics",
          weight: 20,
        },
        {
          code: "COLLABORATION_COMMUNICATION",
          name: "Collaboration & Communication",
          description:
            "Measures teamwork, communication skills, and collaboration",
          weight: 15,
        },
        {
          code: "INNOVATION_IMPROVEMENT",
          name: "Innovation & Improvement",
          description:
            "Assesses creative thinking and process improvement initiatives",
          weight: 10,
        },
        {
          code: "LEARNING_GROWTH",
          name: "Learning & Growth",
          description:
            "Evaluates continuous learning and professional development",
          weight: 5,
        },
        {
          code: "BEHAVIOR_CULTURE",
          name: "Behavior & Culture",
          description: "Measures adherence to company values and cultural fit",
          weight: 5,
        },
      ];
      for (const k of defaultKpis) {
        await this.kpiModel.updateOne(
          { code: k.code },
          { $setOnInsert: { ...k, isActive: true } },
          { upsert: true },
        );
      }

      console.log("Database seeded successfully!");
      console.log("Default credentials:");
      console.log("Admin - username: admin, password: admin123");
      console.log("User - username: john.doe, password: user123");
    } catch (error) {
      console.error("Error seeding database:", error);
    }
  }
}
