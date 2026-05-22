import {
  BadRequestException,
  ConflictException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import {
  AssignmentListQueryDtoV2,
  AssignmentResponseDtoV2,
  AssignmentStatsQueryDtoV2,
  BulkCreateAssignmentDtoV2,
  CreateAssignmentDtoV2,
  KpiScoringQueryDtoV2,
  UpdateAssignmentDtoV2,
} from './dto';
import { KpiSetAssignmentRepositoryV2 } from './kpi-set-assignment.repository.v2';
import { KpiSetRepositoryV2 } from './kpi-set.repository.v2';
import { AssignmentStatusV2, KpiSetAssignmentDocumentV2 } from './schemas';
import { UserRole } from '../users/schemas/user.schema.v2';
import { UsersServiceV2 } from '../users/users.service.v2';

/** User context from JWT for role-based access */
interface UserContext {
  sub: string;
  role: string;
}

/**
 * KPI Set Assignment Service V2
 * Handles business logic for KPI set assignments
 */
@Injectable()
export class KpiSetAssignmentServiceV2 {
  constructor(
    private readonly assignmentRepository: KpiSetAssignmentRepositoryV2,
    private readonly kpiSetRepository: KpiSetRepositoryV2,
    @Inject(forwardRef(() => UsersServiceV2))
    private readonly usersService: UsersServiceV2,
  ) {}

  /**
   * Create a single assignment
   */
  async createAssignment(
    dto: CreateAssignmentDtoV2,
    organizationId: string,
  ): Promise<AssignmentResponseDtoV2> {
    // Validate IDs
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID format');
    }
    if (!Types.ObjectId.isValid(dto.userId)) {
      throw new BadRequestException('Invalid user ID format');
    }
    if (!Types.ObjectId.isValid(dto.setId)) {
      throw new BadRequestException('Invalid set ID format');
    }
    const orgObjectId = new Types.ObjectId(organizationId);

    // Check if set exists
    const set = await this.kpiSetRepository.findById(dto.setId);
    if (!set) {
      throw new NotFoundException(`KPI Set with ID '${dto.setId}' not found`);
    }

    // Check for duplicate active assignment
    const duplicateFilter: Record<string, unknown> = {
      userId: new Types.ObjectId(dto.userId),
      setId: new Types.ObjectId(dto.setId),
      status: AssignmentStatusV2.ACTIVE,
      organizationId: orgObjectId,
    };
    const existingAssignment = await this.assignmentRepository.findOne(duplicateFilter);

    if (existingAssignment) {
      throw new ConflictException('User already has an active assignment for this KPI set');
    }

    // Create assignment
    const assignmentData: Record<string, unknown> = {
      userId: new Types.ObjectId(dto.userId),
      setId: new Types.ObjectId(dto.setId),
      status: AssignmentStatusV2.ACTIVE,
      assignedDate: new Date(),
      organizationId: orgObjectId,
    };
    const assignment = await this.assignmentRepository.create(assignmentData);

    return this.mapToResponse(assignment);
  }

  /**
   * Bulk create assignments
   */
  async bulkCreateAssignments(
    dto: BulkCreateAssignmentDtoV2,
    organizationId: string,
  ): Promise<{
    created: number;
    skipped: number;
    message: string;
  }> {
    const hasUserIds = dto.userIds && dto.userIds.length > 0;
    const hasUserId = !!dto.userId;
    const hasSetIds = dto.setIds && dto.setIds.length > 0;
    const hasSetId = !!dto.setId;

    const bulkUserIdsAndSetIds = hasUserIds && hasSetIds;
    const oneSetManyUsers = hasUserIds && hasSetId;
    const oneUserManySets = hasUserId && hasSetIds;

    if (!bulkUserIdsAndSetIds && !oneSetManyUsers && !oneUserManySets) {
      throw new BadRequestException(
        'Must provide (userIds + setIds), or (userIds + setId), or (userId + setIds)',
      );
    }

    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID format');
    }
    const orgObjectId = new Types.ObjectId(organizationId);

    let assignments: Array<{ userId: string; setId: string }> = [];

    if (bulkUserIdsAndSetIds) {
      for (const userId of dto.userIds!) {
        for (const setId of dto.setIds!) {
          assignments.push({ userId, setId });
        }
      }
      const mode = dto.assignmentMode ?? 'add';
      if (mode === 'replace') {
        for (const userId of dto.userIds!) {
          const deleteFilter: Record<string, unknown> = {
            userId: new Types.ObjectId(userId),
            status: AssignmentStatusV2.ACTIVE,
            organizationId: orgObjectId,
          };
          await this.assignmentRepository.deleteMany(deleteFilter);
        }
      }
    } else if (oneSetManyUsers) {
      assignments = dto.userIds!.map((userId) => ({
        userId,
        setId: dto.setId!,
      }));
    } else if (oneUserManySets) {
      assignments = dto.setIds!.map((setId) => ({
        userId: dto.userId!,
        setId,
      }));
    }

    // Validate all IDs
    for (const assignment of assignments) {
      if (!Types.ObjectId.isValid(assignment.userId)) {
        throw new BadRequestException(`Invalid user ID format: ${assignment.userId}`);
      }
      if (!Types.ObjectId.isValid(assignment.setId)) {
        throw new BadRequestException(`Invalid set ID format: ${assignment.setId}`);
      }
    }

    // Validate all sets exist
    const uniqueSetIds = [...new Set(assignments.map((a) => a.setId))];
    const sets = await Promise.all(
      uniqueSetIds.map((setId) => this.kpiSetRepository.findById(setId)),
    );

    sets.forEach((set, index) => {
      if (!set) {
        throw new NotFoundException(`KPI Set with ID '${uniqueSetIds[index]}' not found`);
      }
    });

    // Create assignments, skipping duplicates
    let created = 0;
    let skipped = 0;

    for (const assignment of assignments) {
      // Check for duplicate
      const bulkDuplicateFilter: Record<string, unknown> = {
        userId: new Types.ObjectId(assignment.userId),
        setId: new Types.ObjectId(assignment.setId),
        status: AssignmentStatusV2.ACTIVE,
        organizationId: orgObjectId,
      };
      const exists = await this.assignmentRepository.findOne(bulkDuplicateFilter);

      if (exists) {
        skipped++;
        continue;
      }

      // Create assignment
      const assignmentData: Record<string, unknown> = {
        userId: new Types.ObjectId(assignment.userId),
        setId: new Types.ObjectId(assignment.setId),
        status: AssignmentStatusV2.ACTIVE,
        assignedDate: new Date(),
        organizationId: orgObjectId,
      };
      await this.assignmentRepository.create(assignmentData);

      created++;
    }

    return {
      created,
      skipped,
      message: `Created ${created} assignment(s), skipped ${skipped} duplicate(s)`,
    };
  }

  /**
   * Get assignment by ID
   */
  async getAssignmentById(
    id: string,
    organizationId?: string | null,
  ): Promise<AssignmentResponseDtoV2> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid assignment ID format');
    }

    const filter: Record<string, unknown> = { _id: new Types.ObjectId(id) };
    if (organizationId) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    const assignment = await this.assignmentRepository.findOne(filter);
    if (!assignment) {
      throw new NotFoundException(`Assignment with ID '${id}' not found`);
    }

    return this.mapToResponse(assignment);
  }

  /**
   * Update assignment status
   */
  async updateAssignment(
    id: string,
    dto: UpdateAssignmentDtoV2,
    organizationId?: string | null,
  ): Promise<AssignmentResponseDtoV2> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid assignment ID format');
    }

    const filter: Record<string, unknown> = { _id: new Types.ObjectId(id) };
    if (organizationId) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    const assignment = await this.assignmentRepository.findOne(filter);
    if (!assignment) {
      throw new NotFoundException(`Assignment with ID '${id}' not found`);
    }

    // Use scoped filter for atomic update (avoids TOCTOU gap)
    const updated = await this.assignmentRepository.updateOne(filter, {
      status: dto.status,
    });

    if (!updated) {
      throw new NotFoundException(`Assignment with ID '${id}' not found after update`);
    }

    return this.mapToResponse(updated);
  }

  /**
   * Delete assignment
   */
  async deleteAssignment(id: string, organizationId?: string | null): Promise<{ message: string }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid assignment ID format');
    }

    const filter: Record<string, unknown> = { _id: new Types.ObjectId(id) };
    if (organizationId) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    const assignment = await this.assignmentRepository.findOne(filter);
    if (!assignment) {
      throw new NotFoundException(`Assignment with ID '${id}' not found`);
    }

    // Use scoped filter for atomic delete (avoids TOCTOU gap)
    await this.assignmentRepository.deleteOne(filter);

    return {
      message: 'Assignment deleted successfully',
    };
  }

  /**
   * API 1: Get paginated list of users with their KPI set assignments
   * GET /v2/kpi/set-assignments
   */
  async getAssignmentsList(
    query: AssignmentListQueryDtoV2,
    organizationId?: string,
  ): Promise<{
    data: Record<string, unknown>[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const page = query.page || 1;
    const limit = query.limit || 10;

    return this.assignmentRepository.getPaginatedAssignmentsWithUserDetails({
      page,
      limit,
      search: query.search,
      department: query.department,
      status: query.status,
      organizationId,
    });
  }

  /**
   * KPI Scoring list: users the current user is allowed to score.
   * - Admin/SuperAdmin: all users
   * - Reporting/Functional manager: only direct reportees
   * - Other users: none
   * GET /v2/kpi/kpi-scoring
   */
  async getKpiScoringList(
    user: UserContext | undefined,
    query: KpiScoringQueryDtoV2,
    organizationId?: string,
  ): Promise<{
    data: Record<string, unknown>[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const isAdmin = user?.role === UserRole.ADMIN || user?.role === UserRole.SUPER_ADMIN;

    let allowedUserIds: string[] | undefined;

    if (!user) {
      return {
        data: [],
        total: 0,
        page,
        limit,
        totalPages: 0,
      };
    }

    if (isAdmin) {
      allowedUserIds = undefined; // see everyone
    } else {
      const reporteeIds = await this.usersService.getDirectReporteeIds(user.sub);
      if (reporteeIds.length === 0) {
        return {
          data: [],
          total: 0,
          page,
          limit,
          totalPages: 0,
        };
      }
      allowedUserIds = reporteeIds;
    }

    return this.assignmentRepository.getPaginatedAssignmentsWithUserDetails({
      page,
      limit,
      search: query.search,
      department: query.department,
      status: query.status,
      allowedUserIds,
      reportingManagerId: query.reportingManager,
      functionalManagerId: query.functionalManager,
      organizationId,
    });
  }

  /**
   * API 3: Get assignment statistics
   * GET /v2/kpi/set-assignments/stats
   */
  async getAssignmentStats(
    query: AssignmentStatsQueryDtoV2,
    organizationId?: string,
  ): Promise<Record<string, unknown>> {
    return this.assignmentRepository.getAssignmentStats({
      department: query.department,
      timeline: query.timeline,
      organizationId,
    });
  }

  /**
   * Map assignment document to response DTO
   */
  private mapToResponse(
    assignment: KpiSetAssignmentDocumentV2 | Record<string, unknown>,
  ): AssignmentResponseDtoV2 {
    const doc = assignment as Record<string, unknown>;
    const response: AssignmentResponseDtoV2 = {
      id: (doc._id as { toString: () => string }).toString(),
      organizationId:
        typeof doc.organizationId === 'string'
          ? doc.organizationId
          : ((doc.organizationId as { toString: () => string })?.toString() ?? ''),
      userId:
        typeof doc.userId === 'string'
          ? doc.userId
          : (doc.userId as { toString: () => string }).toString(),
      setId:
        typeof doc.setId === 'string'
          ? doc.setId
          : (doc.setId as { toString: () => string }).toString(),
      status: doc.status as AssignmentStatusV2,
      assignedDate: doc.assignedDate as Date,
      assignedBy: (doc.assignedBy as { toString: () => string } | undefined)?.toString(),
      createdAt: doc.createdAt as Date,
      updatedAt: doc.updatedAt as Date,
    };

    return response;
  }
}
