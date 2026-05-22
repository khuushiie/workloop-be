import { Types } from 'mongoose';
import { TimelineType, ApprovalStatusV2, AssignmentStatusV2 } from '../../../../src/v2/kpi/schemas';

export const mockKpis = {
  valid: {
    code: 'KPI001',
    name: 'Complete Code Reviews',
    description: 'Review at least 5 pull requests per week',
    category: 'Development',
    isActive: true,
  },
  valid2: {
    code: 'KPI002',
    name: 'Fix Bugs',
    description: 'Fix at least 3 critical bugs',
    category: 'Development',
    isActive: true,
  },
  valid3: {
    code: 'KPI003',
    name: 'Write Documentation',
    description: 'Document new features',
    category: 'Documentation',
    isActive: true,
  },
  inactive: {
    code: 'KPI999',
    name: 'Inactive KPI',
    description: 'This is inactive',
    category: 'Other',
    isActive: false,
  },
  invalid: {
    code: '',
    name: 'Invalid KPI',
  },
};

export const mockKpiSets = {
  weekly: {
    code: 'SET-W-001',
    name: 'Developer Weekly Goals',
    description: 'Weekly performance goals for developers',
    timeline: TimelineType.WEEKLY,
    kpiIds: [], // To be populated with actual KPI IDs in tests
    points: 10,
    minKpisToComplete: 2,
    isActive: true,
  },
  monthly: {
    code: 'SET-M-001',
    name: 'Developer Monthly Targets',
    description: 'Monthly targets for developers',
    timeline: TimelineType.MONTHLY,
    kpiIds: [],
    points: 50,
    minKpisToComplete: 3,
    isActive: true,
  },
  yearly: {
    code: 'SET-Y-001',
    name: 'Annual Goals',
    description: 'Yearly goals for all employees',
    timeline: TimelineType.YEARLY,
    kpiIds: [],
    points: 100,
    isActive: true,
  },
  inactive: {
    code: 'SET-W-999',
    name: 'Inactive Set',
    description: 'This is inactive',
    timeline: TimelineType.WEEKLY,
    kpiIds: [],
    points: 5,
    isActive: false,
  },
};

export const mockAssignments = {
  active: {
    userId: new Types.ObjectId(),
    setId: new Types.ObjectId(),
    status: AssignmentStatusV2.ACTIVE,
    assignedDate: new Date('2026-02-01'),
  },
  inactive: {
    userId: new Types.ObjectId(),
    setId: new Types.ObjectId(),
    status: AssignmentStatusV2.INACTIVE,
    assignedDate: new Date('2026-01-01'),
  },
};

export const mockScores = {
  pending: {
    userId: new Types.ObjectId(),
    setId: new Types.ObjectId(),
    kpiCompletionStatus: [
      { kpiId: new Types.ObjectId(), isCompleted: true },
      { kpiId: new Types.ObjectId(), isCompleted: false },
    ],
    pointsEarned: 5,
    period: '2026-W05',
    periodStart: new Date('2026-02-03'),
    periodEnd: new Date('2026-02-09'),
    comment: 'Good progress',
    approvalStatus: ApprovalStatusV2.PENDING,
  },
  approved: {
    userId: new Types.ObjectId(),
    setId: new Types.ObjectId(),
    kpiCompletionStatus: [
      { kpiId: new Types.ObjectId(), isCompleted: true },
      { kpiId: new Types.ObjectId(), isCompleted: true },
    ],
    pointsEarned: 10,
    period: '2026-W04',
    periodStart: new Date('2026-01-27'),
    periodEnd: new Date('2026-02-02'),
    comment: 'Excellent work',
    approvalStatus: ApprovalStatusV2.APPROVED,
    approvedById: new Types.ObjectId(),
    approvedAt: new Date('2026-02-03'),
  },
  rejected: {
    userId: new Types.ObjectId(),
    setId: new Types.ObjectId(),
    kpiCompletionStatus: [
      { kpiId: new Types.ObjectId(), isCompleted: false },
      { kpiId: new Types.ObjectId(), isCompleted: false },
    ],
    pointsEarned: 0,
    period: '2026-W03',
    periodStart: new Date('2026-01-20'),
    periodEnd: new Date('2026-01-26'),
    comment: 'Needs improvement',
    approvalStatus: ApprovalStatusV2.REJECTED,
    approvedById: new Types.ObjectId(),
    approvedAt: new Date('2026-01-27'),
  },
};

export const mockUsers = {
  employee: {
    _id: new Types.ObjectId(),
    email: 'employee@company.com',
    role: 'EMPLOYEE',
    profile: {
      fullName: 'John Doe',
      employeeId: 'EMP001',
      department: 'IT',
      position: 'Developer',
    },
  },
  manager: {
    _id: new Types.ObjectId(),
    email: 'manager@company.com',
    role: 'MANAGER',
    profile: {
      fullName: 'Jane Smith',
      employeeId: 'EMP002',
      department: 'IT',
      position: 'Team Lead',
    },
  },
  admin: {
    _id: new Types.ObjectId(),
    email: 'admin@company.com',
    role: 'ADMIN',
    profile: {
      fullName: 'Admin User',
      employeeId: 'ADM001',
      department: 'HR',
      position: 'Administrator',
    },
  },
};
