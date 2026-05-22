import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { ConflictException, NotFoundException, BadRequestException } from '@nestjs/common';
import { KpiSetAssignmentServiceV2 } from '../../../src/v2/kpi/kpi-set-assignment.service.v2';
import { KpiSetAssignmentRepositoryV2 } from '../../../src/v2/kpi/kpi-set-assignment.repository.v2';
import { KpiSetRepositoryV2 } from '../../../src/v2/kpi/kpi-set.repository.v2';
import { AssignmentStatusV2, TimelineType } from '../../../src/v2/kpi/schemas';
import { CreateAssignmentDtoV2, BulkCreateAssignmentDtoV2, UpdateAssignmentDtoV2 } from '../../../src/v2/kpi/dto';

describe('KpiSetAssignmentServiceV2', () => {
  let service: KpiSetAssignmentServiceV2;
  let assignmentRepository: jest.Mocked<KpiSetAssignmentRepositoryV2>;
  let kpiSetRepository: jest.Mocked<KpiSetRepositoryV2>;

  const mockUserId = new Types.ObjectId().toString();
  const mockUserId2 = new Types.ObjectId().toString();
  const mockSetId = new Types.ObjectId().toString();
  const mockSetId2 = new Types.ObjectId().toString();
  const mockAssignmentId = new Types.ObjectId().toString();
  const mockOrgId = new Types.ObjectId().toString();

  const mockSet = {
    _id: new Types.ObjectId(mockSetId),
    code: 'SET-W-001',
    name: 'Developer Weekly Goals',
    timeline: TimelineType.WEEKLY,
    kpiIds: [],
    points: 10,
    isActive: true,
  };

  const mockAssignment = {
    _id: new Types.ObjectId(mockAssignmentId),
    organizationId: new Types.ObjectId(mockOrgId),
    userId: new Types.ObjectId(mockUserId),
    setId: new Types.ObjectId(mockSetId),
    status: AssignmentStatusV2.ACTIVE,
    assignedDate: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KpiSetAssignmentServiceV2,
        {
          provide: KpiSetAssignmentRepositoryV2,
          useValue: {
            create: jest.fn(),
            findById: jest.fn(),
            findOne: jest.fn(),
            updateById: jest.fn(),
            deleteById: jest.fn(),
            getPaginatedAssignmentsWithUserDetails: jest.fn(),
            getAssignmentStats: jest.fn(),
          },
        },
        {
          provide: KpiSetRepositoryV2,
          useValue: {
            findById: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<KpiSetAssignmentServiceV2>(KpiSetAssignmentServiceV2);
    assignmentRepository = module.get(KpiSetAssignmentRepositoryV2);
    kpiSetRepository = module.get(KpiSetRepositoryV2);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createAssignment', () => {
    const createDto: CreateAssignmentDtoV2 = {
      userId: mockUserId,
      setId: mockSetId,
    };

    it('should create assignment with valid data', async () => {
      kpiSetRepository.findById.mockResolvedValue(mockSet as any);
      assignmentRepository.findOne.mockResolvedValue(null);
      assignmentRepository.create.mockResolvedValue(mockAssignment as any);

      const result = await service.createAssignment(createDto, mockOrgId);

      expect(kpiSetRepository.findById).toHaveBeenCalledWith(mockSetId);
      expect(assignmentRepository.findOne).toHaveBeenCalled();
      expect(assignmentRepository.create).toHaveBeenCalled();
      expect(result.userId).toBe(mockUserId);
      expect(result.setId).toBe(mockSetId);
    });

    it('should throw NotFoundException if set does not exist', async () => {
      kpiSetRepository.findById.mockResolvedValue(null);

      await expect(service.createAssignment(createDto, mockOrgId)).rejects.toThrow(NotFoundException);
      expect(assignmentRepository.create).not.toHaveBeenCalled();
    });

    it('should throw ConflictException for duplicate ACTIVE assignment', async () => {
      kpiSetRepository.findById.mockResolvedValue(mockSet as any);
      assignmentRepository.findOne.mockResolvedValue(mockAssignment as any);

      await expect(service.createAssignment(createDto, mockOrgId)).rejects.toThrow(ConflictException);
      expect(assignmentRepository.create).not.toHaveBeenCalled();
    });

    it('should allow duplicate if previous is INACTIVE', async () => {
      const inactiveAssignment = { ...mockAssignment, status: AssignmentStatusV2.INACTIVE };
      kpiSetRepository.findById.mockResolvedValue(mockSet as any);
      assignmentRepository.findOne.mockResolvedValue(null);
      assignmentRepository.create.mockResolvedValue(mockAssignment as any);

      await service.createAssignment(createDto, mockOrgId);

      expect(assignmentRepository.create).toHaveBeenCalled();
    });

    it('should set status to ACTIVE by default', async () => {
      kpiSetRepository.findById.mockResolvedValue(mockSet as any);
      assignmentRepository.findOne.mockResolvedValue(null);
      assignmentRepository.create.mockResolvedValue(mockAssignment as any);

      await service.createAssignment(createDto, mockOrgId);

      expect(assignmentRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ status: AssignmentStatusV2.ACTIVE }),
      );
    });

    it('should throw BadRequestException for invalid user ID', async () => {
      const invalidDto = { ...createDto, userId: 'invalid-id' };

      await expect(service.createAssignment(invalidDto, mockOrgId)).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException for invalid set ID', async () => {
      const invalidDto = { ...createDto, setId: 'invalid-id' };

      await expect(service.createAssignment(invalidDto, mockOrgId)).rejects.toThrow(BadRequestException);
    });
  });

  describe('bulkCreateAssignments', () => {
    it('should create multiple assignments for multiple users', async () => {
      const bulkDto: BulkCreateAssignmentDtoV2 = {
        userIds: [mockUserId, mockUserId2],
        setId: mockSetId,
      };

      kpiSetRepository.findById.mockResolvedValue(mockSet as any);
      assignmentRepository.findOne.mockResolvedValue(null);
      assignmentRepository.create.mockResolvedValue(mockAssignment as any);

      const result = await service.bulkCreateAssignments(bulkDto, mockOrgId);

      expect(kpiSetRepository.findById).toHaveBeenCalledWith(mockSetId);
      expect(assignmentRepository.create).toHaveBeenCalledTimes(2);
      expect(result.created).toBe(2);
      expect(result.skipped).toBe(0);
    });

    it('should create multiple assignments for single user', async () => {
      const bulkDto: BulkCreateAssignmentDtoV2 = {
        userId: mockUserId,
        setIds: [mockSetId, mockSetId2],
      };

      kpiSetRepository.findById.mockResolvedValueOnce(mockSet as any);
      kpiSetRepository.findById.mockResolvedValueOnce({ ...mockSet, _id: new Types.ObjectId(mockSetId2) } as any);
      assignmentRepository.findOne.mockResolvedValue(null);
      assignmentRepository.create.mockResolvedValue(mockAssignment as any);

      const result = await service.bulkCreateAssignments(bulkDto, mockOrgId);

      expect(assignmentRepository.create).toHaveBeenCalledTimes(2);
      expect(result.created).toBe(2);
    });

    it('should skip existing ACTIVE assignments', async () => {
      const bulkDto: BulkCreateAssignmentDtoV2 = {
        userIds: [mockUserId, mockUserId2],
        setId: mockSetId,
      };

      kpiSetRepository.findById.mockResolvedValue(mockSet as any);
      assignmentRepository.findOne
        .mockResolvedValueOnce(mockAssignment as any)
        .mockResolvedValueOnce(null);
      assignmentRepository.create.mockResolvedValue(mockAssignment as any);

      const result = await service.bulkCreateAssignments(bulkDto, mockOrgId);

      expect(assignmentRepository.create).toHaveBeenCalledTimes(1);
      expect(result.created).toBe(1);
      expect(result.skipped).toBe(1);
    });

    it('should throw NotFoundException if any set does not exist', async () => {
      const bulkDto: BulkCreateAssignmentDtoV2 = {
        userId: mockUserId,
        setIds: [mockSetId, mockSetId2],
      };

      kpiSetRepository.findById.mockResolvedValueOnce(mockSet as any);
      kpiSetRepository.findById.mockResolvedValueOnce(null);

      await expect(service.bulkCreateAssignments(bulkDto, mockOrgId)).rejects.toThrow(NotFoundException);
      expect(assignmentRepository.create).not.toHaveBeenCalled();
    });

    it('should return summary with created and skipped counts', async () => {
      const bulkDto: BulkCreateAssignmentDtoV2 = {
        userIds: [mockUserId, mockUserId2],
        setId: mockSetId,
      };

      kpiSetRepository.findById.mockResolvedValue(mockSet as any);
      assignmentRepository.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(mockAssignment as any);
      assignmentRepository.create.mockResolvedValue(mockAssignment as any);

      const result = await service.bulkCreateAssignments(bulkDto, mockOrgId);

      expect(result).toMatchObject({
        created: 1,
        skipped: 1,
        message: expect.stringContaining('Created 1'),
      });
    });

    it('should throw BadRequestException if neither userIds+setId nor userId+setIds provided', async () => {
      const invalidDto: BulkCreateAssignmentDtoV2 = {
        userIds: [mockUserId],
      };

      await expect(service.bulkCreateAssignments(invalidDto, mockOrgId)).rejects.toThrow(BadRequestException);
    });
  });

  describe('updateAssignment', () => {
    const updateDto: UpdateAssignmentDtoV2 = {
      status: AssignmentStatusV2.INACTIVE,
    };

    it('should update assignment status', async () => {
      const updatedAssignment = { ...mockAssignment, status: AssignmentStatusV2.INACTIVE };
      assignmentRepository.findById.mockResolvedValue(mockAssignment as any);
      assignmentRepository.updateById.mockResolvedValue(updatedAssignment as any);

      const result = await service.updateAssignment(mockAssignmentId, updateDto);

      expect(assignmentRepository.findById).toHaveBeenCalledWith(mockAssignmentId);
      expect(assignmentRepository.updateById).toHaveBeenCalledWith(
        mockAssignmentId,
        expect.objectContaining({ status: AssignmentStatusV2.INACTIVE }),
      );
      expect(result.status).toBe(AssignmentStatusV2.INACTIVE);
    });

    it('should throw NotFoundException if assignment does not exist', async () => {
      assignmentRepository.findById.mockResolvedValue(null);

      await expect(service.updateAssignment(mockAssignmentId, updateDto)).rejects.toThrow(
        NotFoundException,
      );
      expect(assignmentRepository.updateById).not.toHaveBeenCalled();
    });
  });

  describe('deleteAssignment', () => {
    it('should hard delete assignment', async () => {
      assignmentRepository.findById.mockResolvedValue(mockAssignment as any);
      assignmentRepository.deleteById.mockResolvedValue(true);

      const result = await service.deleteAssignment(mockAssignmentId);

      expect(assignmentRepository.findById).toHaveBeenCalledWith(mockAssignmentId);
      expect(assignmentRepository.deleteById).toHaveBeenCalledWith(mockAssignmentId);
      expect(result.message).toContain('deleted successfully');
    });

    it('should throw NotFoundException if does not exist', async () => {
      assignmentRepository.findById.mockResolvedValue(null);

      await expect(service.deleteAssignment(mockAssignmentId)).rejects.toThrow(NotFoundException);
      expect(assignmentRepository.deleteById).not.toHaveBeenCalled();
    });
  });

  describe('getAssignmentsList', () => {
    it('should return paginated user list with assignments', async () => {
      const mockResponse = {
        data: [
          {
            userId: mockUserId,
            userName: 'John Doe',
            assignedSets: [],
            totalActiveSets: 1,
            totalInactiveSets: 0,
          },
        ],
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      };
      assignmentRepository.getPaginatedAssignmentsWithUserDetails.mockResolvedValue(mockResponse);

      const result = await service.getAssignmentsList({ page: 1, limit: 10 });

      expect(assignmentRepository.getPaginatedAssignmentsWithUserDetails).toHaveBeenCalled();
      expect(result.data).toHaveLength(1);
    });

    it('should filter by search (name, email, employeeId)', async () => {
      const mockResponse = { data: [], total: 0, page: 1, limit: 10, totalPages: 0 };
      assignmentRepository.getPaginatedAssignmentsWithUserDetails.mockResolvedValue(mockResponse);

      await service.getAssignmentsList({ page: 1, limit: 10, search: 'John' });

      expect(assignmentRepository.getPaginatedAssignmentsWithUserDetails).toHaveBeenCalledWith(
        expect.objectContaining({ search: 'John' }),
      );
    });

    it('should filter by department', async () => {
      const mockResponse = { data: [], total: 0, page: 1, limit: 10, totalPages: 0 };
      assignmentRepository.getPaginatedAssignmentsWithUserDetails.mockResolvedValue(mockResponse);

      await service.getAssignmentsList({ page: 1, limit: 10, department: 'IT' });

      expect(assignmentRepository.getPaginatedAssignmentsWithUserDetails).toHaveBeenCalledWith(
        expect.objectContaining({ department: 'IT' }),
      );
    });

    it('should filter by status', async () => {
      const mockResponse = { data: [], total: 0, page: 1, limit: 10, totalPages: 0 };
      assignmentRepository.getPaginatedAssignmentsWithUserDetails.mockResolvedValue(mockResponse);

      await service.getAssignmentsList({ page: 1, limit: 10, status: AssignmentStatusV2.ACTIVE });

      expect(assignmentRepository.getPaginatedAssignmentsWithUserDetails).toHaveBeenCalledWith(
        expect.objectContaining({ status: AssignmentStatusV2.ACTIVE }),
      );
    });
  });

  describe('getAssignmentStats', () => {
    it('should return correct user counts', async () => {
      const mockStats = {
        totalUsers: 150,
        usersWithAssignments: 120,
        usersWithoutAssignments: 30,
        totalAssignments: 450,
        activeAssignments: 380,
        inactiveAssignments: 70,
      };
      assignmentRepository.getAssignmentStats.mockResolvedValue(mockStats as any);

      const result = await service.getAssignmentStats({});

      expect(result.totalUsers).toBe(150);
      expect(result.usersWithAssignments).toBe(120);
    });

    it('should filter by department', async () => {
      const mockStats = { totalUsers: 50 } as any;
      assignmentRepository.getAssignmentStats.mockResolvedValue(mockStats);

      await service.getAssignmentStats({ department: 'IT' });

      expect(assignmentRepository.getAssignmentStats).toHaveBeenCalledWith(
        expect.objectContaining({ department: 'IT' }),
      );
    });

    it('should filter by timeline', async () => {
      const mockStats = { totalUsers: 50 } as any;
      assignmentRepository.getAssignmentStats.mockResolvedValue(mockStats);

      await service.getAssignmentStats({ timeline: TimelineType.WEEKLY });

      expect(assignmentRepository.getAssignmentStats).toHaveBeenCalledWith(
        expect.objectContaining({ timeline: TimelineType.WEEKLY }),
      );
    });
  });

  describe('getAssignmentById', () => {
    it('should return assignment by ID', async () => {
      assignmentRepository.findById.mockResolvedValue(mockAssignment as any);

      const result = await service.getAssignmentById(mockAssignmentId);

      expect(assignmentRepository.findById).toHaveBeenCalledWith(mockAssignmentId);
      expect(result.id).toBe(mockAssignmentId);
    });

    it('should throw NotFoundException if not found', async () => {
      assignmentRepository.findById.mockResolvedValue(null);

      await expect(service.getAssignmentById(mockAssignmentId)).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException for invalid ID format', async () => {
      await expect(service.getAssignmentById('invalid-id')).rejects.toThrow(BadRequestException);
    });
  });

  describe('Edge Cases and Additional Coverage', () => {
    describe('bulkCreateAssignments - edge cases', () => {
      it('should handle all assignments being skipped', async () => {
        const bulkDto: BulkCreateAssignmentDtoV2 = {
          userIds: [mockUserId, mockUserId2],
          setId: mockSetId,
        };

        kpiSetRepository.findById.mockResolvedValue(mockSet as any);
        assignmentRepository.findOne.mockResolvedValue(mockAssignment as any);

        const result = await service.bulkCreateAssignments(bulkDto, mockOrgId);

        expect(result.created).toBe(0);
        expect(result.skipped).toBe(2);
      });

      it('should validate all user IDs', async () => {
        const bulkDto: BulkCreateAssignmentDtoV2 = {
          userIds: ['invalid-id', mockUserId],
          setId: mockSetId,
        };

        await expect(service.bulkCreateAssignments(bulkDto, mockOrgId)).rejects.toThrow(BadRequestException);
      });

      it('should validate all set IDs', async () => {
        const bulkDto: BulkCreateAssignmentDtoV2 = {
          userId: mockUserId,
          setIds: ['invalid-id', mockSetId],
        };

        await expect(service.bulkCreateAssignments(bulkDto, mockOrgId)).rejects.toThrow(BadRequestException);
      });

      it('should handle mixed success and skip', async () => {
        const bulkDto: BulkCreateAssignmentDtoV2 = {
          userIds: [mockUserId, mockUserId2],
          setId: mockSetId,
        };

        kpiSetRepository.findById.mockResolvedValue(mockSet as any);
        assignmentRepository.findOne
          .mockResolvedValueOnce(mockAssignment as any)
          .mockResolvedValueOnce(null);
        assignmentRepository.create.mockResolvedValue(mockAssignment as any);

        const result = await service.bulkCreateAssignments(bulkDto, mockOrgId);

        expect(result.created).toBe(1);
        expect(result.skipped).toBe(1);
        expect(result.message).toContain('Created 1');
        expect(result.message).toContain('skipped 1');
      });
    });

    describe('createAssignment - validation edge cases', () => {
      it('should set assignedDate to current date', async () => {
        const createDto: CreateAssignmentDtoV2 = {
          userId: mockUserId,
          setId: mockSetId,
        };
        kpiSetRepository.findById.mockResolvedValue(mockSet as any);
        assignmentRepository.findOne.mockResolvedValue(null);
        assignmentRepository.create.mockResolvedValue(mockAssignment as any);

        await service.createAssignment(createDto, mockOrgId);

        expect(assignmentRepository.create).toHaveBeenCalledWith(
          expect.objectContaining({
            assignedDate: expect.any(Date),
          }),
        );
      });
    });

    describe('updateAssignment - validation', () => {
      it('should only update status field', async () => {
        const updateDto: UpdateAssignmentDtoV2 = {
          status: AssignmentStatusV2.INACTIVE,
        };
        assignmentRepository.findById.mockResolvedValue(mockAssignment as any);
        assignmentRepository.updateById.mockResolvedValue(mockAssignment as any);

        await service.updateAssignment(mockAssignmentId, updateDto);

        expect(assignmentRepository.updateById).toHaveBeenCalledWith(
          mockAssignmentId,
          expect.objectContaining({ status: AssignmentStatusV2.INACTIVE }),
        );
      });

      it('should throw BadRequestException for invalid ID format', async () => {
        const updateDto: UpdateAssignmentDtoV2 = { status: AssignmentStatusV2.INACTIVE };

        await expect(service.updateAssignment('invalid-id', updateDto)).rejects.toThrow(
          BadRequestException,
        );
      });
    });

    describe('deleteAssignment - validation', () => {
      it('should throw BadRequestException for invalid ID format', async () => {
        await expect(service.deleteAssignment('invalid-id')).rejects.toThrow(
          BadRequestException,
        );
      });
    });
  });

  describe('Response Mapping', () => {
    it('should correctly map assignment document to response DTO', async () => {
      assignmentRepository.findById.mockResolvedValue(mockAssignment as any);

      const result = await service.getAssignmentById(mockAssignmentId);

      expect(result).toHaveProperty('id');
      expect(result).toHaveProperty('userId');
      expect(result).toHaveProperty('setId');
      expect(result).toHaveProperty('status');
      expect(result).toHaveProperty('assignedDate');
      expect(result).toHaveProperty('createdAt');
      expect(result).toHaveProperty('updatedAt');
    });

    it('should handle optional assignedBy field', async () => {
      const assignmentWithAssignedBy = {
        ...mockAssignment,
        assignedBy: new Types.ObjectId(),
      };
      assignmentRepository.findById.mockResolvedValue(assignmentWithAssignedBy as any);

      const result = await service.getAssignmentById(mockAssignmentId);

      expect(result.assignedBy).toBeDefined();
    });
  });
});
