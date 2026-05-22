import { Model, Types } from 'mongoose';
import {
  KpiDocumentV2,
  KpiSetDocumentV2,
  KpiSetAssignmentDocumentV2,
  KpiSetScoreDocumentV2,
  TimelineType,
  AssignmentStatusV2,
  ApprovalStatusV2,
} from '../../../../src/v2/kpi/schemas';

/**
 * Test Data Builder
 * Helper class to create test data for KPI module
 */
export class TestDataBuilder {
  constructor(
    private readonly kpiModel: Model<KpiDocumentV2>,
    private readonly kpiSetModel: Model<KpiSetDocumentV2>,
    private readonly assignmentModel: Model<KpiSetAssignmentDocumentV2>,
    private readonly scoreModel: Model<KpiSetScoreDocumentV2>,
  ) {}

  /**
   * Create a test KPI
   */
  async createKpi(overrides?: Partial<KpiDocumentV2>): Promise<KpiDocumentV2> {
    const defaultData = {
      code: `KPI${Date.now()}`,
      name: 'Test KPI',
      description: 'Test description',
      category: 'Testing',
      isActive: true,
    };

    const kpi = new this.kpiModel({ ...defaultData, ...overrides });
    return kpi.save();
  }

  /**
   * Create a test KPI Set
   */
  async createKpiSet(
    kpiIds: string[],
    overrides?: Partial<KpiSetDocumentV2>,
  ): Promise<KpiSetDocumentV2> {
    const defaultData = {
      code: `SET${Date.now()}`,
      name: 'Test KPI Set',
      description: 'Test set description',
      timeline: TimelineType.WEEKLY,
      kpiIds: kpiIds.map((id) => new Types.ObjectId(id)),
      points: 10,
      minKpisToComplete: Math.max(1, Math.floor(kpiIds.length / 2)),
      isActive: true,
    };

    const kpiSet = new this.kpiSetModel({ ...defaultData, ...overrides });
    return kpiSet.save();
  }

  /**
   * Create a test assignment
   */
  async createAssignment(
    userId: string,
    setId: string,
    overrides?: Partial<KpiSetAssignmentDocumentV2>,
  ): Promise<KpiSetAssignmentDocumentV2> {
    const defaultData = {
      userId: new Types.ObjectId(userId),
      setId: new Types.ObjectId(setId),
      status: AssignmentStatusV2.ACTIVE,
      assignedDate: new Date(),
    };

    const assignment = new this.assignmentModel({ ...defaultData, ...overrides });
    return assignment.save();
  }

  /**
   * Create a test score
   */
  async createScore(
    userId: string,
    setId: string,
    kpiIds: string[],
    overrides?: Partial<KpiSetScoreDocumentV2>,
  ): Promise<KpiSetScoreDocumentV2> {
    const weekNumber = Math.floor(Math.random() * 52) + 1;
    const weekStr = weekNumber.toString().padStart(2, '0');

    const defaultData = {
      userId: new Types.ObjectId(userId),
      setId: new Types.ObjectId(setId),
      kpiCompletionStatus: kpiIds.map((kpiId) => ({
        kpiId: new Types.ObjectId(kpiId),
        isCompleted: Math.random() > 0.5,
      })),
      pointsEarned: Math.floor(Math.random() * 10),
      period: `2026-W${weekStr}`,
      periodStart: new Date('2026-02-03'),
      periodEnd: new Date('2026-02-09'),
      comment: 'Test score',
      approvalStatus: ApprovalStatusV2.PENDING,
    };

    const score = new this.scoreModel({ ...defaultData, ...overrides });
    return score.save();
  }

  /**
   * Create multiple KPIs
   */
  async createMultipleKpis(count: number): Promise<KpiDocumentV2[]> {
    const promises = [];
    for (let i = 0; i < count; i++) {
      promises.push(
        this.createKpi({
          code: `KPI${Date.now()}-${i}`,
          name: `Test KPI ${i + 1}`,
          category: i % 2 === 0 ? 'Development' : 'Testing',
        }),
      );
    }
    return Promise.all(promises);
  }

  /**
   * Create a complete test scenario
   * Returns KPIs, Set, Assignment, and Score
   */
  async createCompleteScenario(userId: string): Promise<{
    kpis: KpiDocumentV2[];
    kpiSet: KpiSetDocumentV2;
    assignment: KpiSetAssignmentDocumentV2;
    score?: KpiSetScoreDocumentV2;
  }> {
    // Create KPIs
    const kpis = await this.createMultipleKpis(3);
    const kpiIds = kpis.map((kpi) => kpi._id.toString());

    // Create KPI Set
    const kpiSet = await this.createKpiSet(kpiIds, {
      timeline: TimelineType.WEEKLY,
      points: 10,
    });

    // Create Assignment
    const assignment = await this.createAssignment(userId, kpiSet._id.toString());

    return { kpis, kpiSet, assignment };
  }

  /**
   * Clean up all test data
   */
  async cleanupAll(): Promise<void> {
    await Promise.all([
      this.kpiModel.deleteMany({}),
      this.kpiSetModel.deleteMany({}),
      this.assignmentModel.deleteMany({}),
      this.scoreModel.deleteMany({}),
    ]);
  }

  /**
   * Clean up KPIs only
   */
  async cleanupKpis(): Promise<void> {
    await this.kpiModel.deleteMany({});
  }

  /**
   * Clean up KPI Sets only
   */
  async cleanupKpiSets(): Promise<void> {
    await this.kpiSetModel.deleteMany({});
  }

  /**
   * Clean up Assignments only
   */
  async cleanupAssignments(): Promise<void> {
    await this.assignmentModel.deleteMany({});
  }

  /**
   * Clean up Scores only
   */
  async cleanupScores(): Promise<void> {
    await this.scoreModel.deleteMany({});
  }
}
