import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { User, UserDocument } from "../../users/schemas/user.schema";
import { SetScore, SetScoreDocument } from "../schemas/set-score.schema";
import {
  SetAssignment,
  SetAssignmentDocument,
} from "../schemas/set-assignment.schema";
import { KpiSet, KpiSetDocument } from "../schemas/kpi-set.schema";
import { Kpi, KpiDocument } from "../schemas/kpi.schema";
import { UserRole } from "src/common/enum/user-role.enum";
import { KpiApprovalStatus } from "../enums/kpi-scoring-status.enum";

/**
 * User Details Service - Set-Based KPI Scoring
 *
 * This service provides user performance data based on set-based KPI scoring:
 * - Set completion rates over time
 * - Individual KPI completion statistics
 * - Achievements based on set completions
 * - Leaderboard rankings
 */
@Injectable()
export class UserDetailsService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(SetScore.name) private setScoreModel: Model<SetScoreDocument>,
    @InjectModel(SetAssignment.name)
    private setAssignmentModel: Model<SetAssignmentDocument>,
    @InjectModel(KpiSet.name) private kpiSetModel: Model<KpiSetDocument>,
    @InjectModel(Kpi.name) private kpiModel: Model<KpiDocument>,
  ) {}

  async getUserDetails(
    userId: string,
    viewer?: { viewerId: string; viewerRole?: string },
  ) {
    // Validate userId
    let userIdObjectId: Types.ObjectId;
    try {
      userIdObjectId = new Types.ObjectId(userId);
    } catch (error) {
      throw new NotFoundException("Invalid user ID format");
    }

    // Get user basic info
    const user = await this.userModel
      .findById(userIdObjectId)
      .select("-password");
    if (!user) {
      throw new NotFoundException("User not found");
    }

    // Get user's active set assignments
    const assignments = await this.setAssignmentModel
      .find({
        userId: userIdObjectId,
        status: "ACTIVE",
      })
      .populate({
        path: "setId",
        populate: { path: "kpis" },
      })
      .exec();

    const scoreQuery: any = { userId: userIdObjectId };

    const viewerRole = viewer?.viewerRole;
    const isViewingOwnProfile = viewer?.viewerId === userId;

    if (
      isViewingOwnProfile &&
      viewerRole &&
      viewerRole.toLowerCase() !== UserRole.ADMIN.toLowerCase() &&
      viewerRole.toLowerCase() !== UserRole.MANAGER.toLowerCase()
    ) {
      scoreQuery.approvalStatus = KpiApprovalStatus.APPROVED;
    }

    const allScores = await this.setScoreModel
      .find(scoreQuery)
      .populate({
        path: "setId",
        populate: { path: "kpis" },
      })
      .sort({ periodStart: -1 })
      .lean()
      .exec();

    // Calculate user stats
    const stats = await this.calculateUserStats(
      userIdObjectId.toString(),
      assignments,
      allScores,
      allScores,
    );

    // Get achievements
    const achievements = await this.getUserAchievements(
      userIdObjectId.toString(),
      allScores,
    );

    // Get leaderboard data
    const leaderboard = await this.getLeaderboardData(
      userIdObjectId.toString(),
      "overall",
      viewer,
    );

    // Generate comprehensive KPI history
    const kpiHistory = this.generateKpiHistory(allScores);
    const setCompletionTrend = this.generateSetCompletionTrend(
      allScores,
      "week",
    );
    const kpiBreakdown = this.generateKpiBreakdown(allScores, assignments);

    // Generate period-specific achievements for carousel
    const periodAchievements = {
      week: this.getPeriodAchievementsHelper(allScores, "week", 0),
      month: this.getPeriodAchievementsHelper(allScores, "month", 0),
      year: this.getPeriodAchievementsHelper(allScores, "year", 0),
    };

    return {
      user: {
        _id: user._id,
        firstName: user.username?.split(".")?.[0],
        lastName: user.username?.split(".")?.[1],
        email: user.email,
        workEmail: user.workEmail,
        avatar: this.generateAvatar(user.username),
        level: stats.level,
        rank: stats.rank,
        totalPoints: stats.totalPoints,
        currentXP: stats.currentXP,
        nextLevelXP: stats.nextLevelXP,
        averageScore: stats.averageScore,
      },
      dailyPerformance: setCompletionTrend, // For backward compatibility
      kpiScores: kpiBreakdown, // KPI-level breakdown
      assignments: assignments, // KPI Assignments
      kpiHistory, // Comprehensive KPI completion history
      periodAchievements, // Period-specific achievements for carousel
      achievements,
      leaderboard,
      period: "Overall", // Show overall data instead of specific period
    };
  }

  private async calculateUserStats(
    userId: string,
    assignments: any[],
    allScores: any[],
    allScoresForStats: any[],
  ) {
    // Calculate total points from ALL set scores
    const totalPoints = allScores.reduce(
      (sum, score) => sum + (score.pointsEarned || 0),
      0,
    );

    // Medieval level system based on total points
    const medievalLevels = [
      { name: "Soldier", minXP: 0, maxXP: 10 },
      { name: "Knight", minXP: 10, maxXP: 25 },
      { name: "King", minXP: 25, maxXP: 50 },
      { name: "Emperor", minXP: 50, maxXP: 100 },
      { name: "Legend", minXP: 100, maxXP: 200 },
      { name: "Divine", minXP: 200, maxXP: Infinity },
    ];

    const currentLevel =
      medievalLevels.find(
        (level) => totalPoints >= level.minXP && totalPoints < level.maxXP,
      ) || medievalLevels[medievalLevels.length - 1];

    const currentXP = totalPoints - currentLevel.minXP;

    // Find next level
    const currentLevelIndex = medievalLevels.indexOf(currentLevel);
    const nextLevel =
      currentLevelIndex < medievalLevels.length - 1
        ? medievalLevels[currentLevelIndex + 1]
        : null;

    const nextLevelXP = nextLevel
      ? nextLevel.minXP - currentLevel.minXP
      : currentLevel.maxXP - currentLevel.minXP;

    // Calculate average completion rate overall
    const totalSetScores = allScores.length;
    const totalCompleted = allScores.filter((s) => s.pointsEarned > 0).length;
    const averageScore =
      totalSetScores > 0
        ? (totalCompleted / totalSetScores) * 5 // Normalize to 0-5 scale for compatibility
        : 0;

    // Get overall rank
    const rank = await this.getUserOverallRank(userId);

    return {
      level: currentLevel.name,
      rank,
      totalPoints,
      currentXP,
      nextLevelXP,
      averageScore: Math.round(averageScore * 10) / 10,
    };
  }

  private async getUserRank(userId: string, startDate: Date, endDate: Date) {
    let userIdObjectId: Types.ObjectId;
    try {
      userIdObjectId = new Types.ObjectId(userId);
    } catch (error) {
      return 1;
    }

    // Aggregate set completion points for the period
    const allUsers = await this.setScoreModel.aggregate([
      { $match: { periodStart: { $gte: startDate, $lte: endDate } } },
      { $group: { _id: "$userId", totalPoints: { $sum: "$pointsEarned" } } },
      { $sort: { totalPoints: -1 } },
    ]);

    if (!allUsers || allUsers.length === 0) {
      return 1;
    }

    const viewerEntry = allUsers.find(
      (u) => u._id.toString() === userIdObjectId.toString(),
    );
    const viewerPoints = viewerEntry?.totalPoints ?? 0;
    const firstIndexWithSamePoints = allUsers.findIndex(
      (u) => u.totalPoints === viewerPoints,
    );
    return (
      (firstIndexWithSamePoints >= 0
        ? firstIndexWithSamePoints
        : allUsers.length) + 1
    );
  }

  /**
   * Generate set completion trend over time
   */
  private generateSetCompletionTrend(scores: any[], period: string = "week") {
    const trendData = [];
    const { startDate, endDate } = this.getDateRangeForPeriod(period);

    // For year periods, show monthly data
    if (period === "year" || period === "lastYear") {
      return this.generateMonthlyCompletionData(scores, startDate, endDate);
    }

    // For other periods, show weekly data
    const weeksToShow = period === "month" || period === "lastMonth" ? 4 : 12;
    const today = new Date();

    for (let i = weeksToShow - 1; i >= 0; i--) {
      const weekStart = new Date(today);
      weekStart.setDate(today.getDate() - i * 7);
      const dayOfWeek = weekStart.getDay();
      const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      weekStart.setDate(weekStart.getDate() - daysToMonday);
      weekStart.setHours(0, 0, 0, 0);

      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekStart.getDate() + 6);
      weekEnd.setHours(23, 59, 59, 999);

      const weekScores = scores.filter((score) => {
        if (!score.periodStart) return false;
        const scoreDate = new Date(score.periodStart);
        return scoreDate >= weekStart && scoreDate <= weekEnd;
      });

      // Calculate completion rate (avg score normalized to 0-5 scale)
      const completedSets = weekScores.filter((s) => s.pointsEarned > 0).length;
      const totalSets = weekScores.length;
      const completionRate =
        totalSets > 0 ? (completedSets / totalSets) * 5 : 0;

      const startDateStr = weekStart.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      });
      const endDateStr = weekEnd.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      });
      const dateRange = `${startDateStr}-${endDateStr}`;

      trendData.push({
        date: dateRange,
        score: Math.round(completionRate * 10) / 10,
      });
    }

    return trendData;
  }

  private generateMonthlyCompletionData(
    scores: any[],
    startDate: Date,
    endDate: Date,
  ) {
    const monthlyData = [];

    for (let i = 11; i >= 0; i--) {
      const monthStart = new Date(startDate);
      monthStart.setMonth(startDate.getMonth() + (11 - i));
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);

      const monthEnd = new Date(monthStart);
      monthEnd.setMonth(monthStart.getMonth() + 1, 0);
      monthEnd.setHours(23, 59, 59, 999);

      const monthScores = scores.filter((score) => {
        if (!score.periodStart) return false;
        const scoreDate = new Date(score.periodStart);
        return scoreDate >= monthStart && scoreDate <= monthEnd;
      });

      const completedSets = monthScores.filter(
        (s) => s.pointsEarned > 0,
      ).length;
      const totalSets = monthScores.length;
      const completionRate =
        totalSets > 0 ? (completedSets / totalSets) * 5 : 0;

      const monthName = monthStart.toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
      });

      monthlyData.push({
        date: monthName,
        score: Math.round(completionRate * 10) / 10,
      });
    }

    return monthlyData;
  }

  /**
   * Generate KPI-level breakdown showing completion statistics per KPI
   */
  private generateKpiBreakdown(scores: any[], assignments: any[]) {
    const kpiStats = new Map();

    // Iterate through all scores and track KPI completion
    scores.forEach((score) => {
      if (!score.setId || !score.setId.kpis) return;

      score.setId.kpis.forEach((kpi: any) => {
        const kpiId = kpi._id.toString();

        if (!kpiStats.has(kpiId)) {
          kpiStats.set(kpiId, {
            name: kpi.name,
            code: kpi.code,
            timesAssigned: 0,
            timesCompleted: 0,
          });
        }

        const stats = kpiStats.get(kpiId);
        stats.timesAssigned++;

        // Check if this KPI was completed in this score
        const completionStatus =
          score.kpiCompletionStatus?.get?.(kpiId) ||
          score.kpiCompletionStatus?.[kpiId];
        if (completionStatus?.isCompleted) {
          stats.timesCompleted++;
        }
      });
    });

    // Convert to array and calculate completion rates
    const kpiBreakdown = Array.from(kpiStats.values()).map((stat) => ({
      name: stat.name,
      score:
        stat.timesAssigned > 0
          ? (stat.timesCompleted / stat.timesAssigned) * 5
          : 0,
      max: 5,
      timesAssigned: stat.timesAssigned,
      timesCompleted: stat.timesCompleted,
      completionRate:
        stat.timesAssigned > 0
          ? Math.round((stat.timesCompleted / stat.timesAssigned) * 100)
          : 0,
    }));

    return kpiBreakdown;
  }

  private async getUserAchievements(userId: string, scores: any[]) {
    // Achievement: First Steps - Complete first set
    const firstStepsCompleted = scores.some((s) => s.pointsEarned > 0);
    const firstStepsDate = firstStepsCompleted
      ? scores.find((s) => s.pointsEarned > 0)?.periodStart
      : null;

    // Achievement: Quality Champion - Complete 5 sets
    const qualityChampionCompleted =
      scores.filter((s) => s.pointsEarned > 0).length >= 5;
    const qualityScores = scores
      .filter((s) => s.pointsEarned > 0)
      .sort(
        (a, b) =>
          new Date(a.periodStart).getTime() - new Date(b.periodStart).getTime(),
      );
    const qualityChampionDate =
      qualityScores.length >= 5 ? qualityScores[4]?.periodStart : null;

    // Achievement: Streak Master - Complete sets in 4 consecutive weeks
    const consecutiveWeeks = this.getConsecutiveWeeks(scores);
    const streakMasterCompleted = consecutiveWeeks >= 4;

    // Achievement: Team Player - Complete 10 sets
    const teamPlayerCompleted =
      scores.filter((s) => s.pointsEarned > 0).length >= 10;
    const teamPlayerDate =
      qualityScores.length >= 10 ? qualityScores[9]?.periodStart : null;

    // Achievement: Innovation Master - Complete 15 sets
    const innovationMasterCompleted =
      scores.filter((s) => s.pointsEarned > 0).length >= 15;
    const innovationMasterDate =
      qualityScores.length >= 15 ? qualityScores[14]?.periodStart : null;

    const completedSets = scores.filter((s) => s.pointsEarned > 0).length;

    return [
      {
        id: 1,
        name: "First Steps",
        completed: firstStepsCompleted,
        date: firstStepsDate
          ? new Date(firstStepsDate).toLocaleDateString()
          : null,
        progress: firstStepsCompleted ? 1 : 0,
        max: 1,
      },
      {
        id: 2,
        name: "Quality Champion",
        completed: qualityChampionCompleted,
        date: qualityChampionDate
          ? new Date(qualityChampionDate).toLocaleDateString()
          : null,
        progress: Math.min(completedSets, 5),
        max: 5,
      },
      {
        id: 3,
        name: "Streak Master",
        completed: streakMasterCompleted,
        date: streakMasterCompleted ? new Date().toLocaleDateString() : null,
        progress: Math.min(consecutiveWeeks, 4),
        max: 4,
      },
      {
        id: 4,
        name: "Team Player",
        completed: teamPlayerCompleted,
        date: teamPlayerDate
          ? new Date(teamPlayerDate).toLocaleDateString()
          : null,
        progress: Math.min(completedSets, 10),
        max: 10,
      },
      {
        id: 5,
        name: "Innovation Master",
        completed: innovationMasterCompleted,
        date: innovationMasterDate
          ? new Date(innovationMasterDate).toLocaleDateString()
          : null,
        progress: Math.min(completedSets, 15),
        max: 15,
      },
    ];
  }

  private getConsecutiveWeeks(scores: any[]): number {
    const completedScores = scores
      .filter((s) => s.pointsEarned > 0)
      .map((s) => new Date(s.periodStart))
      .sort((a, b) => a.getTime() - b.getTime());

    if (completedScores.length === 0) return 0;

    let maxStreak = 1;
    let currentStreak = 1;

    for (let i = 1; i < completedScores.length; i++) {
      const prevWeek = this.getWeekKey(completedScores[i - 1]);
      const currentWeek = this.getWeekKey(completedScores[i]);

      if (this.areConsecutiveWeeks(prevWeek, currentWeek)) {
        currentStreak++;
        maxStreak = Math.max(maxStreak, currentStreak);
      } else {
        currentStreak = 1;
      }
    }

    return maxStreak;
  }

  private getWeekKey(date: Date): string {
    const year = date.getFullYear();
    const week = this.getWeekNumber(date);
    return `${year}-W${week}`;
  }

  private getWeekNumber(date: Date): number {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
    const week1 = new Date(d.getFullYear(), 0, 4);
    return (
      1 +
      Math.round(
        ((d.getTime() - week1.getTime()) / 86400000 -
          3 +
          ((week1.getDay() + 6) % 7)) /
          7,
      )
    );
  }

  private areConsecutiveWeeks(week1: string, week2: string): boolean {
    const [year1, w1] = week1.split("-W").map(Number);
    const [year2, w2] = week2.split("-W").map(Number);

    if (year1 === year2) {
      return w2 === w1 + 1;
    } else if (year2 === year1 + 1) {
      // Check if week1 is last week of year and week2 is first week of next year
      return w1 >= 52 && w2 === 1;
    }
    return false;
  }

  private async getLeaderboardData(
    userId: string,
    period: string = "week",
    viewer?: { viewerId: string; viewerRole?: string },
  ) {
    let userIdObjectId: Types.ObjectId;
    try {
      userIdObjectId = new Types.ObjectId(userId);
    } catch (error) {
      return []; // Invalid user ID
    }

    const { startDate, endDate } =
      period === "overall"
        ? { startDate: new Date(0), endDate: new Date() }
        : this.getDateRangeForPeriod(period);

    const excludedUsers = await this.userModel
      .find({
        $or: [
          { role: UserRole.ADMIN },
          { status: "inactive" }, // <--- Added Inactive check
        ],
      })
      .select("_id");

    const excludedIds = excludedUsers.map((user) => user._id);

    // --------------------------------------------------------------------
    // OPTIMIZATION 1: Run ONE aggregation to get ALL ranked users.
    // We remove the $limit: 5 and get the complete list, sorted.
    // This is far more efficient than running a second aggregation later.
    // --------------------------------------------------------------------

    const matchCriteria: Record<string, any> = {
      periodStart: { $gte: startDate, $lte: endDate },
      userId: { $nin: excludedIds },
    };    

    if (viewer.viewerRole === UserRole.EMPLOYEE.toLowerCase()) {
      matchCriteria.approvalStatus = "approved";
    }

    const allUsersSorted = await this.setScoreModel.aggregate([
      {
        $match: matchCriteria,
      },
      {
        $group: {
          _id: "$userId",
          totalPoints: { $sum: "$pointsEarned" },
        },
      },
      { $sort: { totalPoints: -1 } },
    ]);

    // --- Handle "Empty Leaderboard" Case ---
    if (allUsersSorted.length === 0) {
      // No scores found. Show the 5 newest users with 0 points.

      // OPTIMIZATION: Check if viewer is one of the 5 newest users.
      const newestUsers = await this.userModel
        .find({ role: { $ne: UserRole.ADMIN }, status: { $ne: "inactive" } })
        .select("_id username firstName lastName email position")
        .sort({ firstName: 1, lastName: 1 })
        .limit(5);

      let viewerInTop = newestUsers.some(
        (u) => u._id.toString() === userIdObjectId.toString(),
      );
      let viewerUser = null;

      if (viewer && !this.isPrivilegedRole(viewer.viewerRole) && !viewerInTop) {
        // OPTIMIZATION: Only query for viewer if they aren't in the list.
        viewerUser = await this.userModel
          .findById(userIdObjectId)
          .select("username email position firstName lastName");
      }

      const leaderboard = newestUsers.map((u, index) => ({
        rank: 1,
        name: u?.firstName
          ? `${u?.firstName}  ${u?.lastName || ""}`
          : "Unknown User",
        avatar: this.generateAvatar(u.username),
        points: 0,
        periodChange: 0,
        crown: true, // All are tied at 0
        position: u?.position || "",
        isCurrentUser: u._id.toString() === userIdObjectId.toString(),
      }));

      if (viewerUser) {
        // Add the viewer (who is not in the top 5 newest)
        leaderboard.push({
          rank: 1,
          name: viewerUser?.firstName
            ? `${viewerUser?.firstName}  ${viewerUser?.lastName || ""}`
            : "You",
          avatar: this.generateAvatar(viewerUser?.username || ""),
          points: 0,
          periodChange: 0,
          crown: true,
          position: viewerUser?.position || "",
          isCurrentUser: true,
        });
      }

      return leaderboard;
    }

    // --- Handle "Populated Leaderboard" Case ---

    // 1. Get the Top 5 from our in-memory list
    const topUsers = allUsersSorted.slice(0, 5);

    // --------------------------------------------------------------------
    // OPTIMIZATION 2: Find the viewer's rank from the same in-memory list.
    // No new database query needed.
    // --------------------------------------------------------------------
    let viewerRank = -1;
    let viewerEntry = null;
    let isViewerInTop = false;

    const viewerIndex = allUsersSorted.findIndex(
      (u) => u._id.toString() === userIdObjectId.toString(),
    );

    if (viewerIndex !== -1) {
      viewerEntry = allUsersSorted[viewerIndex];
      const viewerPoints = viewerEntry.totalPoints || 0;
      // Find the first person with the same points to get the real rank
      const firstIndexWithSamePoints = allUsersSorted.findIndex(
        (u) => (u.totalPoints || 0) === viewerPoints,
      );
      viewerRank = firstIndexWithSamePoints + 1; // 0-based index to 1-based rank
      isViewerInTop = viewerIndex < 5;
    }

    // --------------------------------------------------------------------
    // OPTIMIZATION 3: Collect all user IDs we need (Top 5 + Viewer)
    // --------------------------------------------------------------------
    const userIdsToFetch = new Set(topUsers.map((user) => user._id));
    if (
      viewer &&
      !this.isPrivilegedRole(viewer.viewerRole) &&
      !isViewerInTop &&
      viewerEntry
    ) {
      userIdsToFetch.add(viewerEntry._id);
    }

    // --------------------------------------------------------------------
    // OPTIMIZATION 4: Get all user details in ONE query.
    // --------------------------------------------------------------------
    const userDetailsList = await this.userModel
      .find({
        _id: { $in: Array.from(userIdsToFetch) },
      })
      .select("username firstName lastName position email workEmail");

    const userDetailsMap = new Map(
      userDetailsList.map((user) => [user._id.toString(), user]),
    );

    // 5. Build the raw leaderboard (using your existing logic)
    const leaderboardRaw = topUsers.map((user) => {
      const userDetails = userDetailsMap.get(user._id.toString());
      const displayName =
        `${userDetails?.firstName || ""} ${userDetails?.lastName || ""}`.trim() ||
        "Unknown User";

      return {
        rank: 1, // Will be recalculated after sorting
        name: displayName,
        position: userDetails?.position || "",
        avatar: this.generateAvatar(userDetails?.username || ""),
        points: user.totalPoints || 0,
        periodChange: user.totalPoints || 0,
        crown: false, // Will be recalculated after sorting
        isCurrentUser: user._id.toString() === userIdObjectId.toString(),
      };
    });

    // 6. Apply your ranking/tie logic (this is good)
    const leaderboard = leaderboardRaw
      .sort((a, b) => (b.points || 0) - (a.points || 0))
      .map((entry, idx, arr) => {
        if (idx === 0) {
          return { ...entry, rank: 1, crown: true };
        }
        const prev = arr[idx - 1];
        const currentPoints = entry.points || 0;
        const prevPoints = prev.points || 0;
        // Note: The "allZero" case is handled by default by the tie logic
        const sameAsPrev = currentPoints === prevPoints;
        const rank = sameAsPrev ? prev.rank : idx + 1;
        const hasCrown = rank === 1;
        return { ...entry, rank, crown: hasCrown };
      });

    // --------------------------------------------------------------------
    // OPTIMIZATION 5: Add the viewer using only in-memory data.
    // This block no longer runs any database queries.
    // --------------------------------------------------------------------
    if (
      viewer &&
      !this.isPrivilegedRole(viewer.viewerRole) &&
      !isViewerInTop &&
      viewerEntry
    ) {
      const viewerDetails = userDetailsMap.get(viewerEntry._id.toString());

      leaderboard.push({
        rank: viewerRank,
        name:
          `${viewerDetails?.firstName || ""} ${viewerDetails?.lastName || ""}`.trim() ||
          "You",
        position: viewerDetails?.position || "",
        avatar: this.generateAvatar(viewerDetails?.username || ""),
        points: viewerEntry.totalPoints,
        periodChange: viewerEntry.totalPoints,
        crown: viewerRank === 1,
        isCurrentUser: true,
      });
    }

    return leaderboard;
  }

  private isPrivilegedRole(role?: string): boolean {
    if (!role) return false;
    const normalized = role.toLowerCase();
    return (
      normalized === UserRole.ADMIN?.toLowerCase() ||
      normalized === UserRole.SUPER_ADMIN?.toLowerCase()
    );
  }

  private generateAvatar(username: string): string {
    if (!username) return "??";
    const firstName = username.split(".")[0];
    const lastName = username.split(".")[1];
    const firstInitial =
      firstName && firstName.length > 0
        ? firstName.charAt(0).toUpperCase()
        : "";
    const lastInitial =
      lastName && lastName.length > 0 ? lastName.charAt(0).toUpperCase() : "";
    return firstInitial + lastInitial || "??";
  }

  private getDateRangeForPeriod(period: string): {
    startDate: Date;
    endDate: Date;
  } {
    const now = new Date();
    const startDate = new Date();
    const endDate = new Date();

    switch (period) {
      case "week":
        const dayOfWeek = now.getDay();
        const daysToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
        startDate.setDate(now.getDate() + daysToMonday);
        startDate.setHours(0, 0, 0, 0);
        endDate.setDate(startDate.getDate() + 6);
        endDate.setHours(23, 59, 59, 999);
        break;

      case "lastWeek":
        const lastWeekStart = new Date(now);
        const dayOfWeekLast = lastWeekStart.getDay();
        const daysToLastMonday = dayOfWeekLast === 0 ? -13 : -6 - dayOfWeekLast;
        startDate.setDate(now.getDate() + daysToLastMonday);
        startDate.setHours(0, 0, 0, 0);
        endDate.setDate(startDate.getDate() + 6);
        endDate.setHours(23, 59, 59, 999);
        break;

      case "month":
        startDate.setDate(1);
        startDate.setHours(0, 0, 0, 0);
        endDate.setMonth(now.getMonth() + 1, 0);
        endDate.setHours(23, 59, 59, 999);
        break;

      case "lastMonth":
        startDate.setMonth(now.getMonth() - 1, 1);
        startDate.setHours(0, 0, 0, 0);
        endDate.setMonth(now.getMonth(), 0);
        endDate.setHours(23, 59, 59, 999);
        break;

      case "year":
        startDate.setMonth(0, 1);
        startDate.setHours(0, 0, 0, 0);
        endDate.setMonth(11, 31);
        endDate.setHours(23, 59, 59, 999);
        break;

      case "lastYear":
        startDate.setFullYear(now.getFullYear() - 1, 0, 1);
        startDate.setHours(0, 0, 0, 0);
        endDate.setFullYear(now.getFullYear() - 1, 11, 31);
        endDate.setHours(23, 59, 59, 999);
        break;

      default:
        const dayOfWeekDefault = now.getDay();
        const daysToMondayDefault =
          dayOfWeekDefault === 0 ? -6 : 1 - dayOfWeekDefault;
        startDate.setDate(now.getDate() + daysToMondayDefault);
        startDate.setHours(0, 0, 0, 0);
        endDate.setDate(startDate.getDate() + 6);
        endDate.setHours(23, 59, 59, 999);
    }

    return { startDate, endDate };
  }

  private getPeriodDisplayName(period: string): string {
    switch (period) {
      case "week":
        return "This Week";
      case "lastWeek":
        return "Last Week";
      case "month":
        return "This Month";
      case "lastMonth":
        return "Last Month";
      case "year":
        return "This Year";
      case "lastYear":
        return "Last Year";
      default:
        return "This Week";
    }
  }

  /**
   * Generate comprehensive KPI completion history organized by periods
   */
  private generateKpiHistory(scores: any[]) {
    const history = {
      weekly: this.generatePeriodHistory(scores, "WEEKLY"),
      monthly: this.generatePeriodHistory(scores, "MONTHLY"),
      yearly: this.generatePeriodHistory(scores, "YEARLY"),
      recent: this.getRecentCompletions(scores, 10),
    };
    return history;
  }

  /**
   * Generate history for a specific timeline (WEEKLY, MONTHLY, YEARLY)
   */
  private generatePeriodHistory(scores: any[], timeline: string) {
    const timelineScores = scores.filter(
      (score) => score.setId && score.setId.timeline === timeline,
    );

    const periodGroups = new Map();

    timelineScores.forEach((score) => {
      const periodKey = this.getPeriodKey(score.periodStart, timeline);

      if (!periodGroups.has(periodKey)) {
        periodGroups.set(periodKey, {
          period: periodKey,
          periodStart: score.periodStart,
          periodEnd: score.periodEnd,
          sets: [],
          totalSets: 0,
          completedSets: 0,
          kpis: new Map(),
        });
      }

      const group = periodGroups.get(periodKey);
      // Build per-set KPI completion list
      const perSetKpis = (score.setId.kpis || []).map((kpi: any) => {
        const kpiId = kpi._id.toString();
        const completionStatus =
          score.kpiCompletionStatus?.get?.(kpiId) ||
          score.kpiCompletionStatus?.[kpiId];
        return {
          kpiId,
          kpiName: kpi.name,
          kpiDescription: kpi.description,
          completed: !!completionStatus?.isCompleted,
          comment: completionStatus?.comment,
        };
      });

      group.sets.push({
        setId: score.setId._id,
        setName: score.setId.name,
        description: score.setId.description,
        pointsEarned: score.pointsEarned,
        completed: score.pointsEarned > 0,
        comment: score.comment,
        scoredAt: score.scoredAt,
        kpis: perSetKpis,
        timeline: score.setId.timeline,
      });

      group.totalSets++;
      if (score.pointsEarned > 0) {
        group.completedSets++;
      }

      // Track individual KPI completions
      if (score.setId.kpis) {
        score.setId.kpis.forEach((kpi: any) => {
          const kpiId = kpi._id.toString();
          const completionStatus =
            score.kpiCompletionStatus?.get?.(kpiId) ||
            score.kpiCompletionStatus?.[kpiId];

          if (!group.kpis.has(kpiId)) {
            group.kpis.set(kpiId, {
              kpiId,
              kpiName: kpi.name,
              kpiCode: kpi.code,
              timesAssigned: 0,
              timesCompleted: 0,
              completions: [],
            });
          }

          const kpiData = group.kpis.get(kpiId);
          kpiData.timesAssigned++;

          if (completionStatus?.isCompleted) {
            kpiData.timesCompleted++;
            kpiData.completions.push({
              period: periodKey,
              completed: true,
              comment: completionStatus.comment,
              scoredAt: score.scoredAt,
            });
          } else {
            kpiData.completions.push({
              period: periodKey,
              completed: false,
              comment: completionStatus?.comment,
              scoredAt: score.scoredAt,
            });
          }
        });
      }
    });

    // Convert to array and sort by period
    return Array.from(periodGroups.values())
      .map((group) => ({
        ...group,
        kpis: Array.from(group.kpis.values()),
        completionRate:
          group.totalSets > 0
            ? Math.round((group.completedSets / group.totalSets) * 100)
            : 0,
      }))
      .sort(
        (a, b) =>
          new Date(b.periodStart).getTime() - new Date(a.periodStart).getTime(),
      );
  }

  /**
   * Get recent KPI completions across all timelines
   */
  private getRecentCompletions(scores: any[], limit: number) {
    return scores
      .filter((score) => score.pointsEarned > 0)
      .slice(0, limit)
      .map((score) => ({
        setId: score.setId._id,
        setName: score.setId.name,
        timeline: score.setId.timeline,
        period: this.getPeriodKey(score.periodStart, score.setId.timeline),
        pointsEarned: score.pointsEarned,
        comment: score.comment,
        scoredAt: score.scoredAt,
        kpis:
          score.setId.kpis?.map((kpi: any) => {
            const kpiId = kpi._id.toString();
            const completionStatus =
              score.kpiCompletionStatus?.get?.(kpiId) ||
              score.kpiCompletionStatus?.[kpiId];
            return {
              kpiId,
              kpiName: kpi.name,
              completed: completionStatus?.isCompleted || false,
              comment: completionStatus?.comment,
            };
          }) || [],
      }));
  }

  /**
   * Get achievements for a specific period (week, month, year) - Private helper
   */
  private getPeriodAchievementsHelper(
    scores: any[],
    periodType: "week" | "month" | "year",
    periodOffset: number = 0,
  ) {
    const now = new Date();
    let startDate: Date;
    let endDate: Date;

    if (periodType === "week") {
      const dayOfWeek = now.getDay();
      const daysToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      startDate = new Date(now);
      startDate.setDate(now.getDate() + daysToMonday - periodOffset * 7);
      startDate.setHours(0, 0, 0, 0);
      endDate = new Date(startDate);
      endDate.setDate(startDate.getDate() + 6);
      endDate.setHours(23, 59, 59, 999);
    } else if (periodType === "month") {
      startDate = new Date(now.getFullYear(), now.getMonth() - periodOffset, 1);
      startDate.setHours(0, 0, 0, 0);
      endDate = new Date(
        now.getFullYear(),
        now.getMonth() - periodOffset + 1,
        0,
      );
      endDate.setHours(23, 59, 59, 999);
    } else if (periodType === "year") {
      startDate = new Date(now.getFullYear() - periodOffset, 0, 1);
      startDate.setHours(0, 0, 0, 0);
      endDate = new Date(now.getFullYear() - periodOffset, 11, 31);
      endDate.setHours(23, 59, 59, 999);
    }

    // Filter scores by date AND timeline type to match the selected period type
    const periodScores = scores.filter((score) => {
      const scoreDate = new Date(score.periodStart);
      const isInDateRange = scoreDate >= startDate && scoreDate <= endDate;
      const isCorrectTimeline = this.matchesPeriodType(
        score.setId.timeline,
        periodType,
      );
      return isInDateRange && isCorrectTimeline && score.pointsEarned > 0;
    });

    return {
      periodType,
      periodOffset,
      startDate,
      endDate,
      achievements: periodScores.map((score) => ({
        setId: score.setId._id,
        setName: score.setId.name,
        timeline: score.setId.timeline,
        period: this.getPeriodKey(score.periodStart, score.setId.timeline),
        pointsEarned: score.pointsEarned,
        comment: score.comment,
        scoredAt: score.scoredAt,
        kpis:
          score.setId.kpis?.map((kpi: any) => {
            const kpiId = kpi._id.toString();
            const completionStatus =
              score.kpiCompletionStatus?.get?.(kpiId) ||
              score.kpiCompletionStatus?.[kpiId];
            return {
              kpiId,
              kpiName: kpi.name,
              completed: completionStatus?.isCompleted || false,
              comment: completionStatus?.comment,
            };
          }) || [],
      })),
      totalAchievements: periodScores.length,
      periodDisplay: this.getPeriodDisplayString(
        startDate,
        endDate,
        periodType,
      ),
    };
  }

  /**
   * Get period display string for UI
   */
  private getPeriodDisplayString(
    startDate: Date,
    endDate: Date,
    periodType: string,
  ): string {
    if (periodType === "week") {
      const startStr = startDate.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
      });
      const endStr = endDate.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
      return `${startStr} - ${endStr}`;
    } else if (periodType === "month") {
      return startDate.toLocaleDateString("en-GB", {
        month: "long",
        year: "numeric",
      });
    } else if (periodType === "year") {
      return startDate.getFullYear().toString();
    }
    return "";
  }

  /**
   * Get period key for grouping (e.g., "2024-W15" for weekly, "2024-03" for monthly)
   */
  private getPeriodKey(date: Date, timeline: string): string {
    const d = new Date(date);

    if (timeline === "WEEKLY") {
      const year = d.getFullYear();
      const week = this.getWeekNumber(d);
      return `${year}-W${week.toString().padStart(2, "0")}`;
    } else if (timeline === "MONTHLY") {
      const year = d.getFullYear();
      const month = (d.getMonth() + 1).toString().padStart(2, "0");
      return `${year}-${month}`;
    } else if (timeline === "YEARLY") {
      return d.getFullYear().toString();
    }

    return d.toISOString().split("T")[0];
  }

  /**
   * Check if a set's timeline matches the selected period type
   */
  private matchesPeriodType(
    setTimeline: string,
    periodType: "week" | "month" | "year",
  ): boolean {
    if (periodType === "week") {
      return setTimeline === "WEEKLY";
    } else if (periodType === "month") {
      return setTimeline === "MONTHLY";
    } else if (periodType === "year") {
      return setTimeline === "YEARLY";
    }
    return false;
  }

  /**
   * Get overall rank for the user
   */
  private async getUserOverallRank(userId: string): Promise<number> {
    let userIdObjectId: Types.ObjectId;
    try {
      userIdObjectId = new Types.ObjectId(userId);
    } catch (error) {
      return 1;
    }

    // Get all users ranked by total points
    const allUsers = await this.setScoreModel.aggregate([
      { $group: { _id: "$userId", totalPoints: { $sum: "$pointsEarned" } } },
      { $sort: { totalPoints: -1 } },
    ]);

    if (!allUsers || allUsers.length === 0) {
      return 1;
    }

    const viewerEntry = allUsers.find(
      (u) => u._id.toString() === userIdObjectId.toString(),
    );
    const viewerPoints = viewerEntry?.totalPoints ?? 0;
    const firstIndexWithSamePoints = allUsers.findIndex(
      (u) => u.totalPoints === viewerPoints,
    );
    return (
      (firstIndexWithSamePoints >= 0
        ? firstIndexWithSamePoints
        : allUsers.length) + 1
    );
  }

  /**
   * Get period-specific achievements for carousel navigation
   */
  async getPeriodAchievements(
    userId: string,
    periodType: "week" | "month" | "year",
    periodOffset: number = 0,
  ) {
    // Validate userId
    let userIdObjectId: Types.ObjectId;
    try {
      userIdObjectId = new Types.ObjectId(userId);
    } catch (error) {
      throw new NotFoundException("Invalid user ID format");
    }

    // Get all scores for the user
    const allScores = await this.setScoreModel
      .find({ userId: userIdObjectId })
      .populate({
        path: "setId",
        populate: { path: "kpis" },
      })
      .sort({ periodStart: -1 })
      .lean()
      .exec();

    return this.getPeriodAchievementsHelper(
      allScores,
      periodType,
      periodOffset,
    );
  }
}
