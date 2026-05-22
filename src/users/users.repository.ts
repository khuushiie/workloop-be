import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { User, UserDocument } from "./schemas/user.schema";
import { UserRole } from "src/common/enum/user-role.enum";
import {
  Attendance,
  AttendanceDocument,
} from "src/attendance/schemas/attendance.schema";

export interface ARReminderUser {
  userId: string;
  firstName: string;
  lastName: string;
  email?: string;
  workEmail?: string;
}

@Injectable()
export class UsersRepository {
  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(Attendance.name)
    private attendanceModel: Model<AttendanceDocument>,
  ) {}

  async findById(userId: string | Types.ObjectId): Promise<User | null> {
    return this.userModel
      .findById(userId)
      .select(
        "email workEmail username firstName lastName role reportingManager functionalManager",
      )
      .exec();
  }

  async findUsersInfo(): Promise<User[]> {
    return this.userModel
      .find({ role: { $nin: [UserRole.ADMIN, UserRole.SUPER_ADMIN] } })
      .select("email workEmail firstName lastName joinDate")
      .exec();
  }

  async findUsersWithBirthdayToday(): Promise<User[]> {
    const today = new Date();
    const month = today.getMonth() + 1;
    const day = today.getDate();

    return this.userModel
      .find({
        $expr: {
          $and: [
            { $eq: [{ $month: { $toDate: "$dob" } }, month] },
            { $eq: [{ $dayOfMonth: { $toDate: "$dob" } }, day] },
          ],
        },
      })
      .select("email workEmail firstName lastName dob")
      .exec();
  }

  async findManagerDetails(): Promise<Partial<User>[]> {
    const managerDetails = await this.userModel
      .aggregate([
        {
          $project: {
            _id: 0, // Exclude the user's ID
            managerIds: {
              $filter: {
                input: ["$functionalManager", "$reportingManager"],
                as: "id",
                cond: { $ne: ["$$id", null] },
              },
            },
          },
        },
        {
          $unwind: "$managerIds",
        },
        {
          $group: {
            _id: "$managerIds", // The unique manager's ID
          },
        },
        {
          $lookup: {
            from: this.userModel.collection.name, // The collection name (e.g., 'users')
            localField: "_id", // The manager ID from the current aggregation result
            foreignField: "_id", // The user ID in the 'users' collection
            as: "managerInfo", // The field name where the matched user will be placed (as an array)
          },
        },
        {
          $unwind: "$managerInfo",
        },
        {
          $project: {
            _id: 0, // Exclude the temporary _id field from the grouping stage
            userId: "$managerInfo._id", // Use the actual user ID
            firstName: "$managerInfo.firstName",
            lastName: "$managerInfo.lastName",
            email: "$managerInfo.email",
            workEmail: "$managerInfo.workEmail",
          },
        },
      ])
      .exec();

    return managerDetails as Partial<User>[];
  }

  async findAllAbsentUsers(
    targetDate: Date,
  ): Promise<Partial<ARReminderUser>[]> {
    // Calculate the start and end of the target day
    const startOfDay = new Date(targetDate);
    startOfDay.setHours(0, 0, 0, 0);

    const endOfDay = new Date(targetDate);
    endOfDay.setHours(23, 59, 59, 999);

    const usersToRemind = await this.userModel
      .aggregate([
        {
          $match: {
            role: { $nin: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
          },
        },

        {
          $lookup: {
            from: this.attendanceModel.collection.name, // e.g., 'attendances'
            localField: "_id", // User's ID (the userModel uses _id)
            foreignField: "userId", // The field in the attendance record
            as: "attendanceRecord", // The output array containing matching records

            pipeline: [
              {
                $match: {
                  $and: [{ date: { $gte: startOfDay, $lte: endOfDay } }],
                },
              },
            ],
          },
        },

        {
          $match: {
            $or: [
              { attendanceRecord: { $size: 0 } },
              { "attendanceRecord.0.status": { $ne: "present" } },
            ],
          },
        },

        {
          $project: {
            _id: 0,
            userId: "$_id",
            firstName: 1,
            lastName: 1,
            email: 1,
            workEmail: 1,
          },
        },
      ])
      .exec();

    return usersToRemind as Partial<ARReminderUser>[];
  }
}
