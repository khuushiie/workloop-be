import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { AttendanceDocumentV2, AttendanceV2, LocationV2 } from './schemas';
import { AttendanceStatus, WORK_HOURS_THRESHOLDS } from '../common/constants';

@Injectable()
export class AttendanceRepositoryV2 {
  constructor(
    @InjectModel(AttendanceV2.name)
    private readonly attendanceModel: Model<AttendanceDocumentV2>,
  ) {}

  async createAttendance(data: {
    userId: string | Types.ObjectId;
    date: Date;
    checkInTime: Date;
    checkInLocation?: LocationV2;
    status?: AttendanceStatus;
  }): Promise<AttendanceDocumentV2> {
    /**
     * Store attendance:
     * - date: Logical date at 00:00:00 UTC (e.g., 2026-01-10T00:00:00.000Z)
     * - checkInTime: Actual UTC timestamp (e.g., 2026-01-10T03:30:00.000Z for 9 AM IST)
     */
    const attendance = await this.attendanceModel.create({
      userId: data.userId,
      date: data.date,
      checkInTime: data.checkInTime,
      checkInLocation: data.checkInLocation,
      status: data.status || AttendanceStatus.PRESENT,
      breaks: [],
      totalWorkHours: 0,
      netWorkHours: 0,
      isRegularized: false,
    });

    return attendance;
  }

  async findAttendanceByDate(
    userId: string | Types.ObjectId,
    date: Date,
  ): Promise<AttendanceDocumentV2 | null> {
    /**
     * Query by logical date field directly
     *
     * Input: date = 2026-01-10T00:00:00.000Z (logical date)
     * Query: Find record where date field equals this exact value
     *
     * This works because:
     * - date field is always stored at 00:00:00 UTC
     * - It represents the logical attendance day
     * - We can do exact match on this field
     */
    return this.attendanceModel
      .findOne({
        userId,
        date: date, // Exact match on logical date
      })
      .exec();
  }

  async findAttendancesByDateRange(
    userId: string | Types.ObjectId,
    startDate: Date,
    endDate: Date,
  ): Promise<AttendanceDocumentV2[]> {
    /**
     * Query attendance records within a date range
     *
     * Both startDate and endDate should be logical dates at 00:00:00 UTC
     * Example: Get all attendance for Jan 2026
     * - startDate: 2026-01-01T00:00:00.000Z
     * - endDate: 2026-01-31T00:00:00.000Z
     */
    return this.attendanceModel
      .find({
        userId,
        date: { $gte: startDate, $lte: endDate },
      })
      .sort({ date: -1 })
      .exec();
  }

  async updateCheckOut(
    userId: string | Types.ObjectId,
    date: Date,
    checkOutTime: Date,
    checkOutLocation?: LocationV2,
  ): Promise<AttendanceDocumentV2 | null> {
    /**
     * Update attendance with check-out information
     * - Calculate total work hours and net work hours
     * - Total work hours = checkOutTime - checkInTime
     * - Net work hours = total work hours - total break duration
     */
    const attendance = await this.attendanceModel.findOne({ userId, date }).exec();

    if (!attendance) {
      return null;
    }

    // Calculate total work hours in hours (decimal)
    const checkInTime = new Date(attendance.checkInTime!);
    const totalWorkMs = checkOutTime.getTime() - checkInTime.getTime();
    const totalWorkHours = totalWorkMs / (1000 * 60 * 60); // Convert ms to hours

    // Calculate total break duration
    let totalBreakHours = 0;
    if (attendance.breaks && attendance.breaks.length > 0) {
      for (const breakItem of attendance.breaks) {
        if (breakItem.endTime) {
          const breakDurationMs =
            new Date(breakItem.endTime).getTime() - new Date(breakItem.startTime).getTime();
          totalBreakHours += breakDurationMs / (1000 * 60 * 60);
        }
      }
    }

    // Net work hours = total work hours - break hours
    const netWorkHours = totalWorkHours - totalBreakHours;

    // Update status based on net work hours using thresholds
    let status: AttendanceStatus;
    if (netWorkHours < WORK_HOURS_THRESHOLDS.HALF_DAY) {
      status = AttendanceStatus.ABSENT;
    } else if (netWorkHours < WORK_HOURS_THRESHOLDS.FULL_DAY) {
      status = AttendanceStatus.HALF_DAY;
    } else {
      status = AttendanceStatus.PRESENT;
    }

    attendance.checkOutTime = checkOutTime;
    attendance.checkOutLocation = checkOutLocation;
    attendance.totalWorkHours = Number(totalWorkHours.toFixed(2));
    attendance.netWorkHours = Number(netWorkHours.toFixed(2));
    attendance.status = status;

    // Mark breaks as modified to ensure Mongoose saves subdocument changes
    attendance.markModified('breaks');

    return attendance.save();
  }

  async addBreakStart(
    userId: string | Types.ObjectId,
    date: Date,
    startTime: Date,
    type?: string,
  ): Promise<AttendanceDocumentV2 | null> {
    /**
     * Add a new break (start time) to attendance
     */
    const attendance = await this.attendanceModel.findOne({ userId, date }).exec();

    if (!attendance) {
      return null;
    }

    // Check if there's an ongoing break (without end time)
    const ongoingBreak = attendance.breaks?.find((b) => !b.endTime);
    if (ongoingBreak) {
      return null; // Cannot start a new break while one is ongoing
    }

    const newBreak = {
      startTime,
      type: type || 'general',
      duration: 0,
    };

    attendance.breaks.push(newBreak);

    // Mark breaks as modified to ensure Mongoose saves subdocument changes
    attendance.markModified('breaks');

    return attendance.save();
  }

  async endBreak(
    userId: string | Types.ObjectId,
    date: Date,
    endTime: Date,
  ): Promise<AttendanceDocumentV2 | null> {
    /**
     * End the current ongoing break
     */
    const attendance = await this.attendanceModel.findOne({ userId, date }).exec();

    if (!attendance) {
      return null;
    }

    // Find the ongoing break (without end time)
    const ongoingBreak = attendance.breaks?.find((b) => !b.endTime);
    if (!ongoingBreak) {
      return null; // No ongoing break to end
    }

    // Update the break with end time and duration
    ongoingBreak.endTime = endTime;
    const durationMs = endTime.getTime() - new Date(ongoingBreak.startTime).getTime();
    ongoingBreak.duration = Number((durationMs / (1000 * 60)).toFixed(2)); // Duration in minutes

    // Mark breaks as modified to ensure Mongoose saves subdocument changes
    attendance.markModified('breaks');

    // Recalculate net work hours if checked out
    if (attendance.checkOutTime) {
      const checkInTime = new Date(attendance.checkInTime!);
      const checkOutTime = new Date(attendance.checkOutTime);
      const totalWorkMs = checkOutTime.getTime() - checkInTime.getTime();
      const totalWorkHours = totalWorkMs / (1000 * 60 * 60);

      // Calculate total break duration
      let totalBreakHours = 0;
      for (const breakItem of attendance.breaks) {
        if (breakItem.endTime) {
          const breakDurationMs =
            new Date(breakItem.endTime).getTime() - new Date(breakItem.startTime).getTime();
          totalBreakHours += breakDurationMs / (1000 * 60 * 60);
        }
      }

      const netWorkHours = totalWorkHours - totalBreakHours;
      attendance.totalWorkHours = Number(totalWorkHours.toFixed(2));
      attendance.netWorkHours = Number(netWorkHours.toFixed(2));

      // Update status based on net work hours after break ends using thresholds
      let status: AttendanceStatus;
      if (netWorkHours < WORK_HOURS_THRESHOLDS.HALF_DAY) {
        status = AttendanceStatus.ABSENT;
      } else if (netWorkHours < WORK_HOURS_THRESHOLDS.FULL_DAY) {
        status = AttendanceStatus.HALF_DAY;
      } else {
        status = AttendanceStatus.PRESENT;
      }
      attendance.status = status;
    }

    return attendance.save();
  }

  /**
   * Find attendance records for multiple users within a date range
   * Used for attendance reports
   *
   * @param userIds - Array of user IDs. If empty, returns all records for the date range
   * @param startDate - Start date (inclusive, at 00:00:00 UTC)
   * @param endDate - End date (inclusive, at 00:00:00 UTC)
   */
  async findAttendanceByUserIdsAndDateRange(
    userIds: string[],
    startDate: Date,
    endDate: Date,
  ): Promise<AttendanceDocumentV2[]> {
    const query: FilterQuery<AttendanceDocumentV2> = {
      date: { $gte: startDate, $lte: endDate },
    };

    // If userIds provided, filter by them; otherwise get all records for the date range
    if (userIds.length > 0) {
      // Build user ID conditions (handle both string and ObjectId formats)
      const objectIds = userIds.map((id) => new Types.ObjectId(id));
      query.$or = [{ userId: { $in: objectIds } }, { userId: { $in: userIds } }];
    }

    return this.attendanceModel.find(query).sort({ date: -1 }).lean().exec();
  }

  /**
   * Count attendance records by status for a user within a date range
   * Used for generating attendance summaries
   */
  async countAttendanceByStatus(
    userId: string | Types.ObjectId,
    startDate: Date,
    endDate: Date,
  ): Promise<Record<AttendanceStatus, number>> {
    const pipeline = [
      {
        $match: {
          userId: new Types.ObjectId(userId.toString()),
          date: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ];

    const results = await this.attendanceModel.aggregate(pipeline).exec();

    // Initialize all statuses with 0
    const counts: Record<AttendanceStatus, number> = {
      [AttendanceStatus.NOT_CHECKED_IN]: 0,
      [AttendanceStatus.PRESENT]: 0,
      [AttendanceStatus.ABSENT]: 0,
      [AttendanceStatus.HALF_DAY]: 0,
    };

    // Fill in actual counts
    for (const result of results) {
      if (result._id in counts) {
        counts[result._id as AttendanceStatus] = result.count;
      }
    }

    return counts;
  }

  /**
   * Find attendance record by ID
   */
  async findById(id: string | Types.ObjectId): Promise<AttendanceDocumentV2 | null> {
    return this.attendanceModel.findById(id).exec();
  }

  /**
   * Update attendance record by ID
   */
  async updateById(
    id: string | Types.ObjectId,
    updates: Partial<AttendanceV2>,
  ): Promise<AttendanceDocumentV2 | null> {
    return this.attendanceModel.findByIdAndUpdate(id, { $set: updates }, { new: true }).exec();
  }
}
