import { Types } from 'mongoose';

/** Populated KPI from Mongoose (set.kpiIds) */
export type PopulatedKpi = {
  _id: Types.ObjectId;
  name?: string;
  code?: string;
  description?: string;
};

/** Populated set from Mongoose (assignment.setId) */
export type PopulatedSet = {
  _id: Types.ObjectId;
  name?: string;
  code?: string;
  description?: string;
  timeline?: string;
  kpiIds?: PopulatedKpi[];
};

/** Response shape for GET /v2/kpi/user-details/:userId (uses id, not _id) */
export interface MyPerformanceResponseV2 {
  user: {
    id: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    workEmail?: string;
    avatar: string;
    level: string;
    rank: number;
    totalPoints: number;
    currentXP: number;
    nextLevelXP: number;
    averageScore: number;
  };
  assignments: Array<{
    userId: string;
    setId: {
      id: string;
      name: string;
      description?: string;
      timeline: string;
      kpis: Array<{
        id: string;
        name: string;
        code?: string;
        description?: string;
      }>;
    };
  }>;
  kpiHistory: {
    weekly: PeriodHistoryItem[];
    monthly: PeriodHistoryItem[];
    yearly: PeriodHistoryItem[];
  };
  leaderboard: Array<{
    rank: number;
    name: string;
    avatar: string;
    points: number;
    periodChange: number;
    crown: boolean;
    position: string;
    department: string;
    isCurrentUser: boolean;
  }>;
  period: string;
  achievements: AchievementItem[];
  dailyPerformance: { date: string; score: number }[];
  kpiScores: Array<{
    name: string;
    score: number;
    max: number;
    timesAssigned: number;
    timesCompleted: number;
    completionRate: number;
  }>;
}

export interface PeriodHistoryItem {
  period: string;
  periodStart: string;
  periodEnd: string;
  sets: Array<{
    setId: string;
    setName: string;
    description?: string;
    pointsEarned: number;
    completed: boolean;
    comment?: string;
    scoredAt: string;
    kpis: Array<{
      kpiId: string;
      kpiName: string;
      kpiDescription?: string;
      completed: boolean;
    }>;
    timeline: string;
  }>;
  totalSets?: number;
  completedSets?: number;
  completionRate?: number;
  kpis?: unknown[];
}

export interface AchievementItem {
  id: number;
  name: string;
  completed: boolean;
  date: string | null;
  progress: number;
  max: number;
}

/** Medieval-style level tiers for My Performance (XP from KPI set completions) */
export const MEDIEVAL_LEVELS = [
  { name: 'Soldier', minXP: 0, maxXP: 10 },
  { name: 'Knight', minXP: 10, maxXP: 25 },
  { name: 'King', minXP: 25, maxXP: 50 },
  { name: 'Emperor', minXP: 50, maxXP: 100 },
  { name: 'Legend', minXP: 100, maxXP: 200 },
  { name: 'Divine', minXP: 200, maxXP: Infinity },
] as const;
