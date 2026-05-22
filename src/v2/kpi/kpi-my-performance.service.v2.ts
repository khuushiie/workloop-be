import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { UserRole } from '../users/schemas';
import { UsersRepositoryV2 } from '../users/users.repository.v2';
import { KpiSetAssignmentRepositoryV2 } from './kpi-set-assignment.repository.v2';
import { KpiSetScoreRepositoryV2 } from './kpi-set-score.repository.v2';
import {
  AchievementItem,
  MEDIEVAL_LEVELS,
  MyPerformanceResponseV2,
  PeriodHistoryItem,
  PopulatedKpi,
  PopulatedSet,
} from './my-performance.constants.v2';
import { ApprovalStatusV2, KpiSetScoreDocumentV2 } from './schemas';
import { AssignmentStatusV2 } from './schemas/kpi-set-assignment.schema.v2';
import { TimelineType } from './schemas/kpi-set.schema.v2';

export type { MyPerformanceResponseV2 } from './my-performance.constants.v2';

@Injectable()
export class KpiMyPerformanceServiceV2 {
  constructor(
    private readonly assignmentRepository: KpiSetAssignmentRepositoryV2,
    private readonly scoreRepository: KpiSetScoreRepositoryV2,
    private readonly usersRepository: UsersRepositoryV2,
  ) {}

  async getMyPerformance(
    userId: string,
    options: {
      viewerId: string;
      viewerRole?: string;
      onlyApprovedScores?: boolean;
      completionTrendTimeline?: string;
      completionTrendOffset?: number;
      organizationId?: string;
    },
  ): Promise<MyPerformanceResponseV2> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new NotFoundException('Invalid user ID format');
    }

    // Find user, scoped by organization
    const userFilter: Record<string, unknown> = {
      _id: new Types.ObjectId(userId),
    };
    if (options.organizationId) {
      if (!Types.ObjectId.isValid(options.organizationId)) {
        throw new BadRequestException('Invalid organization ID format');
      }
      userFilter.organizationId = new Types.ObjectId(options.organizationId);
    }
    const userDoc = await this.usersRepository.findOne(userFilter);
    if (!userDoc) {
      throw new NotFoundException('User not found');
    }

    const isOwnProfile = options.viewerId === userId;
    const isReportingManager =
      options.viewerId ===
      (userDoc as { reportingManagerId?: Types.ObjectId }).reportingManagerId?.toString();
    const isFunctionalManager =
      options.viewerId ===
      (userDoc as { functionalManagerId?: Types.ObjectId }).functionalManagerId?.toString();
    const canViewAll =
      this.isPrivilegedRole(options.viewerRole) || isReportingManager || isFunctionalManager;
    const canView = isOwnProfile || canViewAll;
    if (!canView) {
      throw new ForbiddenException(
        'You can only view your own performance, or be admin/superadmin or reporting/functional manager of this user to view.',
      );
    }

    const profile = await this.usersRepository.findProfileByUserId(userId);
    const workEmail = (userDoc as { workEmail?: string }).workEmail ?? '';
    const email = (userDoc as { email?: string }).email ?? workEmail;
    const firstName = profile?.firstName ?? '';
    const lastName = profile?.lastName ?? '';

    const assignments = await this.assignmentRepository.findUserAssignmentsWithDetails(
      userId,
      AssignmentStatusV2.ACTIVE,
      options.organizationId,
    );

    // When user views own profile: only approved/completed scores. When admin/superadmin/rep manager/func manager views: all (pending + approved).
    const onlyApproved = isOwnProfile && !canViewAll && (options.onlyApprovedScores ?? true);
    const allScores = await this.scoreRepository.findUserScoresWithSetAndKpis(userId, {
      approvalStatus: onlyApproved ? ApprovalStatusV2.APPROVED : undefined,
      limit: 500,
      organizationId: options.organizationId,
    });

    const stats = this.calculateUserStats(userId, allScores);
    const kpiHistory = this.generateKpiHistory(allScores);
    const { leaderboard, viewedUserRank } = await this.getLeaderboard(
      userId,
      options.viewerId,
      options.viewerRole,
      onlyApproved,
    );
    const achievements = this.getAchievements(allScores);
    const dailyPerformance = this.generateSetCompletionTrend(allScores);
    const kpiScores = this.generateKpiBreakdown(allScores);

    return {
      user: {
        id: userId,
        firstName: firstName || undefined,
        lastName: lastName || undefined,
        email: email || undefined,
        workEmail: workEmail || undefined,
        avatar: this.avatarFromName(firstName, lastName, workEmail),
        level: stats.level,
        rank: viewedUserRank,
        totalPoints: stats.totalPoints,
        currentXP: stats.currentXP,
        nextLevelXP: stats.nextLevelXP,
        averageScore: stats.averageScore,
      },
      assignments: assignments
        .map((a) => {
          const setDoc = a.setId as unknown as PopulatedSet | null;
          if (!setDoc || !setDoc._id) return null;
          const kpis = Array.isArray(setDoc.kpiIds)
            ? setDoc.kpiIds.map((k: PopulatedKpi) => ({
                id: k._id.toString(),
                name: k.name ?? '',
                code: k.code,
                description: k.description,
              }))
            : [];
          return {
            userId: a.userId.toString(),
            setId: {
              id: setDoc._id.toString(),
              name: setDoc.name ?? '',
              description: setDoc.description,
              timeline: setDoc.timeline ?? TimelineType.WEEKLY,
              kpis,
            },
          };
        })
        .filter((x): x is NonNullable<typeof x> => x != null),
      kpiHistory,
      leaderboard,
      period: 'Overall',
      achievements,
      dailyPerformance,
      kpiScores,
    };
  }

  private isPrivilegedRole(role?: string): boolean {
    if (!role) return false;
    const r = role.toLowerCase();
    return r === UserRole.ADMIN?.toLowerCase() || r === UserRole.SUPER_ADMIN?.toLowerCase();
  }

  private avatarFromName(firstName: string, lastName: string, email: string): string {
    const a = firstName?.trim().charAt(0)?.toUpperCase() ?? '';
    const b = lastName?.trim().charAt(0)?.toUpperCase() ?? '';
    if (a || b) return (a + b).trim() || '??';
    const part = email?.split('@')[0] ?? '';
    return part.slice(0, 2).toUpperCase() || '??';
  }

  private calculateUserStats(
    _userId: string,
    scores: KpiSetScoreDocumentV2[],
  ): {
    level: string;
    rank: number;
    totalPoints: number;
    currentXP: number;
    nextLevelXP: number;
    averageScore: number;
  } {
    const totalPoints = scores.reduce((sum, s) => sum + (s.pointsEarned ?? 0), 0);
    const currentLevel: (typeof MEDIEVAL_LEVELS)[number] =
      MEDIEVAL_LEVELS.find((l) => totalPoints >= l.minXP && totalPoints < l.maxXP) ??
      MEDIEVAL_LEVELS.at(-1)!;
    const currentXP = totalPoints - currentLevel.minXP;
    const nextLevel: (typeof MEDIEVAL_LEVELS)[number] =
      MEDIEVAL_LEVELS[MEDIEVAL_LEVELS.indexOf(currentLevel) + 1] ?? currentLevel;
    const nextLevelXP = nextLevel.minXP - currentLevel.minXP;

    const totalSetScores = scores.length;
    const totalCompleted = scores.filter((s) => (s.pointsEarned ?? 0) > 0).length;
    const averageScore = totalSetScores > 0 ? (totalCompleted / totalSetScores) * 5 : 0;

    return {
      level: currentLevel.name,
      rank: 0, // Overridden by getLeaderboard's viewedUserRank when building response
      totalPoints,
      currentXP,
      nextLevelXP,
      averageScore: Math.round(averageScore * 10) / 10,
    };
  }

  /** Period key in UTC (e.g. 2026-W07, 2026-02, 2026). */
  private getPeriodKey(date: Date, timeline: string): string {
    const d = new Date(date);
    if (timeline === TimelineType.WEEKLY) {
      const [year, week] = this.getIsoWeekUtc(d);
      return `${year}-W${String(week).padStart(2, '0')}`;
    }
    if (timeline === TimelineType.MONTHLY) {
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    }
    if (timeline === TimelineType.YEARLY) {
      return String(d.getUTCFullYear());
    }
    return d.toISOString().slice(0, 10);
  }

  /** Format date as locale date string in UTC. */
  private formatDateUtc(date: Date): string {
    return date.toLocaleDateString(undefined, { timeZone: 'UTC' });
  }

  /** ISO week number and year in UTC (week 1 = week containing Jan 4). */
  private getIsoWeekUtc(date: Date): [year: number, week: number] {
    const d = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0),
    );
    const day = d.getUTCDay();
    const daysToMonday = day === 0 ? -6 : 1 - day;
    const mondayTime = d.getTime() + daysToMonday * 86400000;
    const monday = new Date(mondayTime);
    const jan4 = new Date(Date.UTC(monday.getUTCFullYear(), 0, 4, 0, 0, 0, 0));
    const jan4Day = jan4.getUTCDay();
    const jan4DaysToMonday = jan4Day === 0 ? -6 : 1 - jan4Day;
    const week1Monday = new Date(
      Date.UTC(monday.getUTCFullYear(), 0, 4 + jan4DaysToMonday, 0, 0, 0, 0),
    );
    const weekNo = 1 + Math.round((mondayTime - week1Monday.getTime()) / 86400000 / 7);
    const thursday = new Date(mondayTime + 3 * 86400000);
    const year = thursday.getUTCFullYear();
    return [year, weekNo];
  }

  private generateKpiHistory(
    scores: KpiSetScoreDocumentV2[],
  ): MyPerformanceResponseV2['kpiHistory'] {
    return {
      weekly: this.generatePeriodHistory(scores, TimelineType.WEEKLY),
      monthly: this.generatePeriodHistory(scores, TimelineType.MONTHLY),
      yearly: this.generatePeriodHistory(scores, TimelineType.YEARLY),
    };
  }

  private generatePeriodHistory(
    scores: KpiSetScoreDocumentV2[],
    timeline: string,
  ): PeriodHistoryItem[] {
    const timelineScores = scores.filter((s) => {
      const setDoc = s.setId as unknown as PopulatedSet | null;
      return setDoc?.timeline === timeline;
    });

    const periodGroups = new Map<
      string,
      {
        period: string;
        periodStart: Date;
        periodEnd: Date;
        sets: PeriodHistoryItem['sets'];
        totalSets: number;
        completedSets: number;
      }
    >();

    for (const score of timelineScores) {
      const setDoc = score.setId as unknown as PopulatedSet | null;
      if (!setDoc?._id) continue;

      const periodKey = this.getPeriodKey(score.periodStart, timeline);
      if (!periodGroups.has(periodKey)) {
        periodGroups.set(periodKey, {
          period: periodKey,
          periodStart: score.periodStart,
          periodEnd: score.periodEnd,
          sets: [],
          totalSets: 0,
          completedSets: 0,
        });
      }

      const group = periodGroups.get(periodKey)!;
      const kpis = (setDoc.kpiIds ?? []).map((kpi: PopulatedKpi) => {
        const kpiId = kpi._id.toString();
        const item = (score.kpiCompletionStatus ?? []).find(
          (c) => (typeof c.kpiId === 'string' ? c.kpiId : c.kpiId.toString()) === kpiId,
        );
        return {
          kpiId,
          kpiName: kpi.name ?? '',
          kpiDescription: kpi.description,
          completed: !!item?.isCompleted,
        };
      });

      group.sets.push({
        setId: setDoc._id.toString(),
        setName: setDoc.name ?? '',
        description: setDoc.description,
        pointsEarned: score.pointsEarned ?? 0,
        completed: (score.pointsEarned ?? 0) > 0,
        comment: score.comment,
        scoredAt: (score as unknown as { createdAt?: Date }).createdAt
          ? new Date((score as unknown as { createdAt: Date }).createdAt).toISOString()
          : new Date(score.periodStart).toISOString(),
        kpis,
        timeline: setDoc.timeline ?? timeline,
      });
      group.totalSets += 1;
      if ((score.pointsEarned ?? 0) > 0) group.completedSets += 1;
    }

    return Array.from(periodGroups.values())
      .map((g) => ({
        ...g,
        periodStart:
          g.periodStart instanceof Date ? g.periodStart.toISOString() : String(g.periodStart),
        periodEnd: g.periodEnd instanceof Date ? g.periodEnd.toISOString() : String(g.periodEnd),
        totalSets: g.totalSets,
        completedSets: g.completedSets,
        completionRate: g.totalSets > 0 ? Math.round((g.completedSets / g.totalSets) * 100) : 0,
      }))
      .sort((a, b) => new Date(b.periodStart).getTime() - new Date(a.periodStart).getTime());
  }

  private async getLeaderboard(
    userId: string,
    viewerId: string,
    _viewerRole?: string,
    onlyApprovedScores: boolean = false,
  ): Promise<{
    leaderboard: MyPerformanceResponseV2['leaderboard'];
    viewedUserRank: number;
  }> {
    const aggregatedRaw = await this.scoreRepository.aggregatePointsByUserId({
      onlyApproved: onlyApprovedScores,
    });

    type PointEntry = { _id: Types.ObjectId; totalPoints: number };
    // Restrict leaderboard to active employees only
    const aggregatedUserIds = aggregatedRaw.map((u: PointEntry) => u._id.toString());
    const activeUserIds = await this.usersRepository.findActiveUserIdsFromList(aggregatedUserIds);
    const aggregated = aggregatedRaw.filter((u: PointEntry) => activeUserIds.has(u._id.toString()));

    const userIdStr = userId;
    const viewerIndex = aggregated.findIndex((u: PointEntry) => u._id.toString() === userIdStr);

    // Build top 5: from scores if enough; otherwise merge with users sorted by name to reach at least 5 (both active-only)
    const pointsById = new Map(
      aggregated.map((u: PointEntry) => [u._id.toString(), u.totalPoints]),
    );
    let top5: PointEntry[];
    if (aggregated.length >= 5) {
      top5 = aggregated.slice(0, 5);
    } else {
      const byName = await this.usersRepository.findUserIdsSortedByName(5, []);
      const combined: PointEntry[] = [
        ...aggregated,
        ...byName
          .filter((x) => !pointsById.has(x._id.toString()))
          .map((x: { _id: Types.ObjectId }) => ({
            _id: x._id,
            totalPoints: 0,
          })),
      ];
      combined.sort((a, b) => (b.totalPoints ?? 0) - (a.totalPoints ?? 0));
      top5 = combined.slice(0, 5);
    }

    const userIdsToFetch = new Set(top5.map((u: PointEntry) => u._id.toString()));
    // Add 6th entry when the profile user (userId) is not in top 5 – shows as "You" when viewer is that user, else their name
    const profileUserNotInTop5 = !top5.some((u: PointEntry) => u._id.toString() === userIdStr);
    if (profileUserNotInTop5) {
      userIdsToFetch.add(userIdStr);
    }

    const userIdsArray = Array.from(userIdsToFetch);
    const [profiles, deptPositionMap] = await Promise.all([
      this.usersRepository.findProfilesByUserIds(userIdsArray),
      this.usersRepository.findDepartmentAndDesignationByUserIds(userIdsArray),
    ]);
    const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));

    const buildEntry = (
      u: PointEntry,
      rank: number,
      isCurrent: boolean,
    ): MyPerformanceResponseV2['leaderboard'][number] => {
      const uid = u._id.toString();
      const profile = profileMap.get(uid);
      const deptPos = deptPositionMap.get(uid);
      const name =
        [profile?.firstName, profile?.lastName].filter(Boolean).join(' ').trim() || 'Unknown';
      const department = deptPos?.department ?? '';
      const position = deptPos?.position ?? '';
      return {
        rank,
        name: isCurrent && viewerId === uid ? 'You' : name,
        avatar: this.avatarFromName(profile?.firstName ?? '', profile?.lastName ?? '', ''),
        points: u.totalPoints ?? 0,
        periodChange: u.totalPoints ?? 0,
        crown: rank === 1,
        position,
        department,
        // Highlight the profile being viewed (userId), so it's correct regardless of who is logged in
        isCurrentUser: uid === userIdStr,
      };
    };

    const leaderboard: MyPerformanceResponseV2['leaderboard'] = [];
    top5.forEach((u: PointEntry, idx: number) => {
      const prev = top5[idx - 1];
      const rank =
        prev && prev.totalPoints === u.totalPoints
          ? (leaderboard[leaderboard.length - 1]?.rank ?? idx + 1)
          : idx + 1;
      leaderboard.push(buildEntry(u, rank, false));
    });

    if (profileUserNotInTop5) {
      const profileUserEntry: PointEntry =
        viewerIndex >= 0
          ? (aggregated[viewerIndex] ?? {
              _id: new Types.ObjectId(userIdStr),
              totalPoints: 0,
            })
          : { _id: new Types.ObjectId(userIdStr), totalPoints: 0 };
      let actualRank: number;
      if (viewerIndex >= 0) {
        const prev = aggregated[viewerIndex - 1];
        actualRank =
          prev && prev.totalPoints === profileUserEntry.totalPoints
            ? aggregated.findIndex(
                (x: PointEntry) => x.totalPoints === profileUserEntry.totalPoints,
              ) + 1
            : viewerIndex + 1;
      } else {
        // User has no score records; rank = same as all other 0-point users (tied)
        const countAboveZero = aggregated.filter(
          (u: PointEntry) => (u.totalPoints ?? 0) > 0,
        ).length;
        actualRank = countAboveZero + 1;
      }
      // isCurrent: true so name shows as "You" when viewerId === userId (self-view)
      leaderboard.push(buildEntry(profileUserEntry, actualRank, true));
    }

    // Viewed user's rank in the full active list (for data.user.rank)
    let viewedUserRank: number;
    if (viewerIndex >= 0) {
      const entry = aggregated[viewerIndex];
      const rankOfFirstWithSamePoints = entry
        ? aggregated.findIndex((x: PointEntry) => x.totalPoints === entry.totalPoints)
        : -1;
      viewedUserRank =
        rankOfFirstWithSamePoints >= 0 ? rankOfFirstWithSamePoints + 1 : viewerIndex + 1;
    } else {
      // User has no score records; same rank as all 0-point users
      const countAboveZero = aggregated.filter((u: PointEntry) => (u.totalPoints ?? 0) > 0).length;
      viewedUserRank = countAboveZero + 1;
    }

    return { leaderboard, viewedUserRank };
  }

  private getAchievements(scores: KpiSetScoreDocumentV2[]): AchievementItem[] {
    const completedScores = scores.filter((s) => (s.pointsEarned ?? 0) > 0);
    const sorted = [...completedScores].sort(
      (a, b) => new Date(a.periodStart).getTime() - new Date(b.periodStart).getTime(),
    );

    const firstSteps = completedScores.length >= 1;
    const qualityChampion = completedScores.length >= 5;
    const streakMaster = this.getConsecutiveWeeks(completedScores) >= 4;
    const teamPlayer = completedScores.length >= 10;
    const innovationMaster = completedScores.length >= 15;

    return [
      {
        id: 1,
        name: 'First Steps',
        completed: firstSteps,
        date: firstSteps && sorted[0] ? this.formatDateUtc(new Date(sorted[0].periodStart)) : null,
        progress: firstSteps ? 1 : 0,
        max: 1,
      },
      {
        id: 2,
        name: 'Quality Champion',
        completed: qualityChampion,
        date:
          qualityChampion && sorted[4] ? this.formatDateUtc(new Date(sorted[4].periodStart)) : null,
        progress: Math.min(completedScores.length, 5),
        max: 5,
      },
      {
        id: 3,
        name: 'Streak Master',
        completed: streakMaster,
        date: streakMaster ? this.formatDateUtc(new Date()) : null,
        progress: Math.min(this.getConsecutiveWeeks(completedScores), 4),
        max: 4,
      },
      {
        id: 4,
        name: 'Team Player',
        completed: teamPlayer,
        date: teamPlayer && sorted[9] ? this.formatDateUtc(new Date(sorted[9].periodStart)) : null,
        progress: Math.min(completedScores.length, 10),
        max: 10,
      },
      {
        id: 5,
        name: 'Innovation Master',
        completed: innovationMaster,
        date:
          innovationMaster && sorted[14]
            ? this.formatDateUtc(new Date(sorted[14].periodStart))
            : null,
        progress: Math.min(completedScores.length, 15),
        max: 15,
      },
    ];
  }

  private getConsecutiveWeeks(scores: KpiSetScoreDocumentV2[]): number {
    const dates = scores
      .filter((s) => (s.pointsEarned ?? 0) > 0)
      .map((s) => new Date(s.periodStart))
      .sort((a, b) => a.getTime() - b.getTime());
    if (dates.length === 0) return 0;

    let maxStreak = 1;
    let current = 1;
    for (let i = 1; i < dates.length; i++) {
      const prevKey = this.getPeriodKey(dates[i - 1]!, TimelineType.WEEKLY);
      const currKey = this.getPeriodKey(dates[i]!, TimelineType.WEEKLY);
      const [y1 = 0, w1 = 0] = prevKey.split('-W').map(Number);
      const [y2 = 0, w2 = 0] = currKey.split('-W').map(Number);
      const consecutive = (y1 === y2 && w2 === w1 + 1) || (y2 === y1 + 1 && w1 >= 52 && w2 === 1);
      if (consecutive) {
        current++;
        maxStreak = Math.max(maxStreak, current);
      } else {
        current = 1;
      }
    }
    return maxStreak;
  }

  private generateSetCompletionTrend(
    scores: KpiSetScoreDocumentV2[],
  ): { date: string; score: number }[] {
    const weeksToShow = 12;
    const now = new Date();
    const todayUtc = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      0,
      0,
      0,
      0,
    );
    const result: { date: string; score: number }[] = [];

    for (let i = weeksToShow - 1; i >= 0; i--) {
      const cursor = new Date(todayUtc - i * 7 * 86400000);
      const day = cursor.getUTCDay();
      const daysToMonday = day === 0 ? 6 : day - 1;
      const weekStart = new Date(cursor.getTime() - daysToMonday * 86400000);
      const weekStartUtc = Date.UTC(
        weekStart.getUTCFullYear(),
        weekStart.getUTCMonth(),
        weekStart.getUTCDate(),
        0,
        0,
        0,
        0,
      );
      const weekEndUtc = weekStartUtc + 6 * 86400000 + 86399999;

      const weekScores = scores.filter((s) => {
        const t = new Date(s.periodStart).getTime();
        return t >= weekStartUtc && t <= weekEndUtc;
      });
      const completed = weekScores.filter((s) => (s.pointsEarned ?? 0) > 0).length;
      const total = weekScores.length;
      const score = total > 0 ? (completed / total) * 5 : 0;

      const weekStartDate = new Date(weekStartUtc);
      const weekEndDate = new Date(weekEndUtc);
      const dateLabel = `${weekStartDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}-${weekEndDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}`;
      result.push({
        date: dateLabel,
        score: Math.round(score * 10) / 10,
      });
    }
    return result;
  }

  private generateKpiBreakdown(
    scores: KpiSetScoreDocumentV2[],
  ): MyPerformanceResponseV2['kpiScores'] {
    const kpiStats = new Map<
      string,
      { name: string; timesAssigned: number; timesCompleted: number }
    >();

    for (const score of scores) {
      const setDoc = score.setId as unknown as PopulatedSet | null;
      const kpis = setDoc?.kpiIds ?? [];
      for (const kpi of kpis) {
        const kpiId = kpi._id.toString();
        if (!kpiStats.has(kpiId)) {
          kpiStats.set(kpiId, {
            name: kpi.name ?? '',
            timesAssigned: 0,
            timesCompleted: 0,
          });
        }
        const stat = kpiStats.get(kpiId)!;
        stat.timesAssigned += 1;
        const item = (score.kpiCompletionStatus ?? []).find(
          (c) => (typeof c.kpiId === 'string' ? c.kpiId : c.kpiId.toString()) === kpiId,
        );
        if (item?.isCompleted) stat.timesCompleted += 1;
      }
    }

    return Array.from(kpiStats.values()).map((s) => ({
      name: s.name,
      score: s.timesAssigned > 0 ? (s.timesCompleted / s.timesAssigned) * 5 : 0,
      max: 5,
      timesAssigned: s.timesAssigned,
      timesCompleted: s.timesCompleted,
      completionRate:
        s.timesAssigned > 0 ? Math.round((s.timesCompleted / s.timesAssigned) * 100) : 0,
    }));
  }
}
