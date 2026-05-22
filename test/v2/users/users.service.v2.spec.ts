/// <reference types="jest" />
import { Test, TestingModule } from "@nestjs/testing";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { Types } from "mongoose";
import { UsersServiceV2 } from "../../../src/v2/users/users.service.v2";
import {
  UsersRepositoryV2,
  CreateUserResult,
} from "../../../src/v2/users/users.repository.v2";
import { MasterConfigServiceV2 } from "../../../src/v2/master-config";
import {
  UserPermissionRepositoryV2,
  PermissionCheckServiceV2,
} from "../../../src/v2/rbac";
import { UserRole, UserStatus } from "../../../src/v2/users/schemas";
import { CreateUserDtoV2 } from "../../../src/v2/users/dto";
import { SortOrder } from "../../../src/v2/common/dto";
import { LeaveRepositoryV2 } from "../../../src/v2/leave/leave.repository.v2";
import { TimesheetRepositoryV2 } from "../../../src/v2/timesheet/timesheet.repository.v2";
import { AttendanceRepositoryV2 } from "../../../src/v2/attendance/attendance.repository.v2";
import { FilesServiceV2 } from "../../../src/v2/files/files.service.v2";
describe("UsersServiceV2", () => {
  let service: UsersServiceV2;
  let repository: jest.Mocked<UsersRepositoryV2>;
  let masterConfigService: jest.Mocked<MasterConfigServiceV2>;

  // Mock IDs
  const mockUserId = new Types.ObjectId("507f1f77bcf86cd799439011");
  const mockProfileId = new Types.ObjectId("507f1f77bcf86cd799439012");

  // Mock UserContext for methods that require it
  const mockUserContext = {
    sub: mockUserId.toString(),
    workEmail: "test@example.com",
    role: UserRole.ADMIN,
    organizationId: "507f1f77bcf86cd799439099",
  };

  // Mock user document
  const mockUserDocument = {
    _id: mockUserId,
    id: mockUserId.toString(),
    email: "john.doe@company.com",
    workEmail: "john.doe@work.com",
    role: UserRole.EMPLOYEE,
    status: UserStatus.ACTIVE,
    createdAt: new Date("2024-01-01"),
    updatedAt: new Date("2024-01-01"),
  };

  // Mock profile document
  const mockProfileDocument = {
    _id: mockProfileId,
    userId: mockUserId,
    employeeId: "EMP001",
    firstName: "John",
    lastName: "Doe",
  };

  // Mock complete user result
  const mockCreateUserResult: CreateUserResult = {
    user: mockUserDocument as any,
    profile: mockProfileDocument as any,
  };

  // Mock repository
  const mockUsersRepository = {
    emailExists: jest.fn(),
    createUserWithRelations: jest.fn(),
    findUsers: jest.fn(),
    findUserById: jest.fn(),
    findByEmail: jest.fn(),
    findProfileByUserId: jest.fn(),
    findProfileByEmployeeId: jest.fn(),
    findProfilesByUserIds: jest.fn(),
    findBankDetailsByUserIds: jest.fn(),
    findEmploymentInfoByUserIds: jest.fn(),
    searchProfiles: jest.fn(),
    countUsers: jest.fn(),
    findUsersForFilter: jest.fn(),
    // Validation methods
    isActiveUser: jest.fn(),
    isActiveRole: jest.fn(),
  };

  // Mock MasterConfigService
  const mockMasterConfigService = {
    isActiveMasterConfig: jest.fn(),
    findById: jest.fn(),
    findByCategoryCode: jest.fn(),
    getEmploymentStatusId: jest.fn(),
  };

  const mockLeaveRepository = {
    countAllPendingLeaveRequests: jest.fn(),
    getLeaveBalance: jest.fn(),
    countAllApprovedLeaveRequestsInCurrentQuarter: jest.fn(),
  };

  const mockTimesheetRepository = {
    countAllPendingTimesheets: jest.fn(),
    getThisMonthHours: jest.fn(),
  };

  const mockAttendanceRepository = {
    findAttendanceByUserIdsAndDateRange: jest.fn(),
  };

  const mockFilesService = {
    uploadFile: jest.fn(),
    deleteFile: jest.fn(),
    getSignedUrl: jest.fn(),
  };

  // Mock RBAC dependencies (for user_permissions_v2 sync)
  const mockUserPermissionRepository = {
    assignRole: jest.fn().mockResolvedValue({}),
  };
  const mockPermissionCheckService = {
    invalidateUser: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersServiceV2,
        {
          provide: UsersRepositoryV2,
          useValue: mockUsersRepository,
        },
        {
          provide: MasterConfigServiceV2,
          useValue: mockMasterConfigService,
        },
        {
          provide: LeaveRepositoryV2,
          useValue: mockLeaveRepository,
        },
        {
          provide: TimesheetRepositoryV2,
          useValue: mockTimesheetRepository,
        },
        {
          provide: AttendanceRepositoryV2,
          useValue: mockAttendanceRepository,
        },
        {
          provide: FilesServiceV2,
          useValue: mockFilesService,
        },
      ],
    }).compile();

    service = module.get<UsersServiceV2>(UsersServiceV2);
    repository = module.get(UsersRepositoryV2);
    masterConfigService = module.get(MasterConfigServiceV2);

    // Reset all mocks
    jest.clearAllMocks();
  });

  describe("createUser", () => {
    // Password is auto-generated as firstName@123
    const createUserDto: CreateUserDtoV2 = {
      email: "john.doe@company.com",
      workEmail: "john.doe@work.com",
      role: UserRole.EMPLOYEE,
      employeeId: "EMP001",
      firstName: "John",
      lastName: "Doe",
      gender: "Male",
      joinDate: "2024-01-15",
      department: "507f1f77bcf86cd799439200",
      designation: "507f1f77bcf86cd799439201",
    };

    // Helper to setup all validation mocks to pass
    const setupValidationMocks = () => {
      repository.emailExists.mockResolvedValue(false);
      repository.findProfileByEmployeeId.mockResolvedValue(null);
      repository.isActiveUser.mockResolvedValue(true);
      repository.isActiveRole.mockResolvedValue(true);
      masterConfigService.isActiveMasterConfig.mockResolvedValue(true);
      masterConfigService.getEmploymentStatusId.mockResolvedValue(new Types.ObjectId());
      repository.createUserWithRelations.mockResolvedValue(
        mockCreateUserResult,
      );
    };

    it("should create a user successfully", async () => {
      setupValidationMocks();

      const result = await service.createUser(createUserDto, mockUserContext);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.user.email).toBe(mockUserDocument.email);
      expect(result.message).toBe("User created successfully");
      expect(repository.emailExists).toHaveBeenCalledWith(createUserDto.email);
      expect(repository.createUserWithRelations).toHaveBeenCalled();
    });

    it("should throw ConflictException if email already exists", async () => {
      repository.emailExists.mockResolvedValue(true);

      await expect(service.createUser(createUserDto, mockUserContext)).rejects.toThrow(
        ConflictException,
      );
      await expect(service.createUser(createUserDto, mockUserContext)).rejects.toThrow(
        "Email already exists",
      );
      expect(repository.createUserWithRelations).not.toHaveBeenCalled();
    });

    it("should throw ConflictException if workEmail already exists", async () => {
      // Setup mock to return false for email check, true for workEmail check
      repository.emailExists
        .mockResolvedValueOnce(false) // email check
        .mockResolvedValueOnce(true); // workEmail check

      await expect(service.createUser(createUserDto, mockUserContext)).rejects.toThrow(
        ConflictException,
      );

      // Re-setup mock for the second assertion (since the service is called twice)
      repository.emailExists
        .mockResolvedValueOnce(false) // email check
        .mockResolvedValueOnce(true); // workEmail check

      await expect(service.createUser(createUserDto, mockUserContext)).rejects.toThrow(
        "Work email already exists",
      );
    });

    it("should throw ConflictException if employeeId already exists", async () => {
      repository.emailExists.mockResolvedValue(false);
      repository.findProfileByEmployeeId.mockResolvedValue(
        mockProfileDocument as any,
      );

      await expect(service.createUser(createUserDto, mockUserContext)).rejects.toThrow(
        ConflictException,
      );
      await expect(service.createUser(createUserDto, mockUserContext)).rejects.toThrow(
        `Employee ID '${createUserDto.employeeId}' already exists`,
      );
    });

    it("should not check workEmail if it equals email", async () => {
      const dtoWithSameEmail: CreateUserDtoV2 = {
        ...createUserDto,
        workEmail: createUserDto.email, // Same as email
      };

      setupValidationMocks();

      await service.createUser(dtoWithSameEmail, mockUserContext);

      // emailExists should only be called once (for the primary email)
      expect(repository.emailExists).toHaveBeenCalledTimes(1);
    });

    it("should auto-generate password as firstName@123", async () => {
      setupValidationMocks();

      await service.createUser(createUserDto, mockUserContext);

      expect(repository.createUserWithRelations).toHaveBeenCalledWith(
        expect.objectContaining({
          user: expect.objectContaining({
            password: "John@123", // firstName@123
          }),
        }),
      );
    });

    it("should generate default password user@123 when firstName not provided", async () => {
      const dtoWithoutFirstName: CreateUserDtoV2 = {
        email: "test@company.com",
        workEmail: "test@work.com",
        employeeId: "EMP002",
        gender: "Male",
        joinDate: "2024-01-15",
        department: "507f1f77bcf86cd799439200",
        designation: "507f1f77bcf86cd799439201",
      };

      setupValidationMocks();

      await service.createUser(dtoWithoutFirstName, mockUserContext);

      expect(repository.createUserWithRelations).toHaveBeenCalledWith(
        expect.objectContaining({
          user: expect.objectContaining({
            password: "user@123",
          }),
        }),
      );
    });

    it("should set default role to EMPLOYEE if not provided", async () => {
      const dtoWithoutRole: CreateUserDtoV2 = {
        email: "test@company.com",
        workEmail: "test@work.com",
        employeeId: "EMP002",
        gender: "Male",
        joinDate: "2024-01-15",
        department: "507f1f77bcf86cd799439200",
        designation: "507f1f77bcf86cd799439201",
      };

      setupValidationMocks();

      await service.createUser(dtoWithoutRole, mockUserContext);

      expect(repository.createUserWithRelations).toHaveBeenCalledWith(
        expect.objectContaining({
          user: expect.objectContaining({
            role: UserRole.EMPLOYEE,
          }),
        }),
      );
    });

    // Validation tests for reporting manager
    it("should throw NotFoundException if reporting manager is not an active user", async () => {
      const dtoWithManager: CreateUserDtoV2 = {
        ...createUserDto,
        reportingManager: "507f1f77bcf86cd799439300",
      };

      repository.emailExists.mockResolvedValue(false);
      repository.findProfileByEmployeeId.mockResolvedValue(null);
      repository.isActiveUser.mockResolvedValue(false);

      await expect(service.createUser(dtoWithManager, mockUserContext)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.createUser(dtoWithManager, mockUserContext)).rejects.toThrow(
        "Reporting manager not found or is not an active user",
      );
    });

    // Validation tests for functional manager
    it("should throw NotFoundException if functional manager is not an active user", async () => {
      const dtoWithManager: CreateUserDtoV2 = {
        ...createUserDto,
        functionalManager: "507f1f77bcf86cd799439301",
      };

      repository.emailExists.mockResolvedValue(false);
      repository.findProfileByEmployeeId.mockResolvedValue(null);
      repository.isActiveUser.mockResolvedValue(false);
      masterConfigService.getEmploymentStatusId.mockResolvedValue(new Types.ObjectId());

      await expect(service.createUser(dtoWithManager, mockUserContext)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.createUser(dtoWithManager, mockUserContext)).rejects.toThrow(
        "Functional manager not found or is not an active user",
      );
    });

    // Validation tests for roleId
    it("should throw NotFoundException if roleId is not an active role", async () => {
      const dtoWithRole: CreateUserDtoV2 = {
        ...createUserDto,
        roleId: "507f1f77bcf86cd799439400",
      };

      repository.emailExists.mockResolvedValue(false);
      repository.findProfileByEmployeeId.mockResolvedValue(null);
      repository.isActiveUser.mockResolvedValue(true);
      repository.isActiveRole.mockResolvedValue(false);
      masterConfigService.getEmploymentStatusId.mockResolvedValue(new Types.ObjectId());

      await expect(service.createUser(dtoWithRole, mockUserContext)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.createUser(dtoWithRole, mockUserContext)).rejects.toThrow(
        "Role not found or is not active",
      );
    });

    // Validation tests for department
    it("should throw NotFoundException if department is not valid in MasterConfig", async () => {
      repository.emailExists.mockResolvedValue(false);
      repository.findProfileByEmployeeId.mockResolvedValue(null);
      repository.isActiveUser.mockResolvedValue(true);
      repository.isActiveRole.mockResolvedValue(true);
      masterConfigService.isActiveMasterConfig.mockResolvedValue(false);
      masterConfigService.getEmploymentStatusId.mockResolvedValue(new Types.ObjectId());

      await expect(service.createUser(createUserDto, mockUserContext)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.createUser(createUserDto, mockUserContext)).rejects.toThrow(
        "Department not found or is not active in MasterConfig",
      );
    });

    // Validation tests for designation
    it("should throw NotFoundException if designation is not valid in MasterConfig", async () => {
      repository.emailExists.mockResolvedValue(false);
      repository.findProfileByEmployeeId.mockResolvedValue(null);
      repository.isActiveUser.mockResolvedValue(true);
      repository.isActiveRole.mockResolvedValue(true);
      masterConfigService.getEmploymentStatusId.mockResolvedValue(new Types.ObjectId());
      // First call for department passes, second for designation fails
      masterConfigService.isActiveMasterConfig
        .mockResolvedValueOnce(true) // department
        .mockResolvedValueOnce(false); // designation

      await expect(service.createUser(createUserDto, mockUserContext)).rejects.toThrow(
        NotFoundException,
      );

      // Re-setup for second assertion
      masterConfigService.isActiveMasterConfig
        .mockResolvedValueOnce(true) // department
        .mockResolvedValueOnce(false); // designation

      await expect(service.createUser(createUserDto, mockUserContext)).rejects.toThrow(
        "Designation not found or is not active in MasterConfig",
      );
    });

    // Validation tests should call with correct categoryCode (lowercase)
    it("should validate department with correct categoryCode", async () => {
      setupValidationMocks();

      await service.createUser(createUserDto, mockUserContext);

      expect(masterConfigService.isActiveMasterConfig).toHaveBeenCalledWith(
        createUserDto.department,
        mockUserContext.organizationId,
        "department",
      );
    });

    it("should validate designation with correct categoryCode", async () => {
      setupValidationMocks();

      await service.createUser(createUserDto, mockUserContext);

      expect(masterConfigService.isActiveMasterConfig).toHaveBeenCalledWith(
        createUserDto.designation,
        mockUserContext.organizationId,
        "designation",
      );
    });

    it('should map gender "male" correctly', async () => {
      const dtoWithMale: CreateUserDtoV2 = {
        ...createUserDto,
        gender: "male",
      };
      setupValidationMocks();

      await service.createUser(dtoWithMale, mockUserContext);

      expect(repository.createUserWithRelations).toHaveBeenCalledWith(
        expect.objectContaining({
          profile: expect.objectContaining({
            gender: "Male",
          }),
        }),
      );
    });

    it('should map gender "female" correctly', async () => {
      const dtoWithFemale: CreateUserDtoV2 = {
        ...createUserDto,
        gender: "female",
      };
      setupValidationMocks();

      await service.createUser(dtoWithFemale, mockUserContext);

      expect(repository.createUserWithRelations).toHaveBeenCalledWith(
        expect.objectContaining({
          profile: expect.objectContaining({
            gender: "Female",
          }),
        }),
      );
    });

    it('should map gender "other" correctly', async () => {
      const dtoWithOther: CreateUserDtoV2 = {
        ...createUserDto,
        gender: "other",
      };
      setupValidationMocks();

      await service.createUser(dtoWithOther, mockUserContext);

      expect(repository.createUserWithRelations).toHaveBeenCalledWith(
        expect.objectContaining({
          profile: expect.objectContaining({
            gender: "Other",
          }),
        }),
      );
    });

    it("should handle invalid gender as undefined", async () => {
      const dtoWithInvalidGender: CreateUserDtoV2 = {
        ...createUserDto,
        gender: "invalid",
      };
      setupValidationMocks();

      await service.createUser(dtoWithInvalidGender, mockUserContext);

      expect(repository.createUserWithRelations).toHaveBeenCalledWith(
        expect.objectContaining({
          profile: expect.objectContaining({
            gender: undefined,
          }),
        }),
      );
    });

    it("should filter out education records without institutionName", async () => {
      const dtoWithEducation: CreateUserDtoV2 = {
        ...createUserDto,
        educationDetails: [
          { institutionName: "MIT", discipline: "CS" },
          { discipline: "Physics" }, // No institutionName - should be filtered
          { institutionName: "  ", discipline: "Math" }, // Empty after trim - should be filtered
        ],
      };
      setupValidationMocks();

      await service.createUser(dtoWithEducation, mockUserContext);

      expect(repository.createUserWithRelations).toHaveBeenCalledWith(
        expect.objectContaining({
          education: [expect.objectContaining({ institutionName: "MIT" })],
        }),
      );
    });

    it("should filter out previous employments without employerName", async () => {
      const dtoWithEmployments: CreateUserDtoV2 = {
        ...createUserDto,
        previousEmployments: [
          { employerName: "Google", designation: "Engineer" },
          { designation: "Manager" }, // No employerName - should be filtered
          { employerName: "  ", designation: "Lead" }, // Empty after trim - should be filtered
        ],
      };
      setupValidationMocks();

      await service.createUser(dtoWithEmployments, mockUserContext);

      expect(repository.createUserWithRelations).toHaveBeenCalledWith(
        expect.objectContaining({
          previousEmployments: [
            expect.objectContaining({ employerName: "Google" }),
          ],
        }),
      );
    });
  });

  describe("findAllUsers", () => {
    const mockUsersData = {
      data: [
        mockUserDocument,
        { ...mockUserDocument, _id: "507f1f77bcf86cd799439013" },
      ],
      total: 2,
    };

    // Helper to setup all findAllUsers mocks
    const setupFindAllMocks = () => {
      repository.findUsers.mockResolvedValue(mockUsersData as any);
      repository.findProfilesByUserIds.mockResolvedValue([
        mockProfileDocument,
      ] as any);
      repository.findBankDetailsByUserIds.mockResolvedValue([]);
      repository.findEmploymentInfoByUserIds.mockResolvedValue([]);
      masterConfigService.findByCategoryCode.mockResolvedValue([]);
    };

    it("should return paginated users successfully", async () => {
      setupFindAllMocks();

      const result = await service.findAllUsers({}, mockUserContext);

      expect(result.data).toHaveLength(2);
      expect(result.pagination.total).toBe(2);
    });

    it("should apply role filter when provided", async () => {
      setupFindAllMocks();

      await service.findAllUsers({ role: UserRole.ADMIN }, mockUserContext);

      expect(repository.findUsers).toHaveBeenCalledWith(
        expect.objectContaining({ role: UserRole.ADMIN }),
        expect.any(Object),
        undefined, // filterByUserIds
      );
    });

    it("should apply status filter when provided", async () => {
      setupFindAllMocks();

      await service.findAllUsers({ status: UserStatus.ACTIVE }, mockUserContext);

      expect(repository.findUsers).toHaveBeenCalledWith(
        expect.objectContaining({ status: UserStatus.ACTIVE }),
        expect.any(Object),
        undefined, // filterByUserIds
      );
    });

    it("should apply email filter when provided", async () => {
      setupFindAllMocks();

      await service.findAllUsers({ email: "test@company.com" }, mockUserContext);

      expect(repository.findUsers).toHaveBeenCalledWith(
        expect.objectContaining({ email: "test@company.com" }),
        expect.any(Object),
        undefined, // filterByUserIds
      );
    });

    it("should use default pagination values", async () => {
      setupFindAllMocks();

      await service.findAllUsers({}, mockUserContext);

      expect(repository.findUsers).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({
          page: 1,
          limit: 10,
          sortBy: "fullName",
          sortOrder: "asc",
        }),
        undefined, // filterByUserIds
      );
    });

    it("should use custom pagination values when provided", async () => {
      setupFindAllMocks();

      await service.findAllUsers({
        page: 2,
        limit: 20,
        sortBy: "email",
        sortOrder: SortOrder.ASC,
      }, mockUserContext);

      expect(repository.findUsers).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({
          page: 2,
          limit: 20,
          sortBy: "email",
          sortOrder: "asc",
        }),
        undefined, // filterByUserIds
      );
    });

    it("should include fullName from profile in response", async () => {
      repository.findUsers.mockResolvedValue({
        data: [mockUserDocument],
        total: 1,
      } as any);
      repository.findProfilesByUserIds.mockResolvedValue([
        mockProfileDocument,
      ] as any);
      repository.findBankDetailsByUserIds.mockResolvedValue([]);
      repository.findEmploymentInfoByUserIds.mockResolvedValue([]);
      masterConfigService.findByCategoryCode.mockResolvedValue([]);

      const result = await service.findAllUsers({}, mockUserContext);

      expect(result.data[0].fullName).toBe("John Doe");
    });

    it("should map bank accounts and employment info correctly", async () => {
      const mockBankAccount = {
        userId: mockUserId,
        accountHolderName: "John Doe",
        accountNumber: "123456",
        ifscCode: "HDFC001",
        bankName: "HDFC",
      };
      const mockEmploymentInfo = {
        userId: mockUserId,
        joinDate: new Date("2024-01-15"),
        workLocation: "Mumbai",
      };
      repository.findUsers.mockResolvedValue({
        data: [mockUserDocument],
        total: 1,
      } as any);
      repository.findProfilesByUserIds.mockResolvedValue([
        mockProfileDocument,
      ] as any);
      repository.findBankDetailsByUserIds.mockResolvedValue([
        mockBankAccount,
      ] as any);
      repository.findEmploymentInfoByUserIds.mockResolvedValue([
        mockEmploymentInfo,
      ] as any);
      masterConfigService.findByCategoryCode.mockResolvedValue([]);

      const result = await service.findAllUsers({}, mockUserContext);

      expect(result.data[0].bankDetails).toBeDefined();
      expect(result.data[0].bankDetails?.accountHolderName).toBe("John Doe");
      expect(result.data[0].joiningDate).toBe("2024-01-15");
    });

    it("should fetch bank accounts and employment info for users", async () => {
      setupFindAllMocks();

      await service.findAllUsers({}, mockUserContext);

      expect(repository.findBankDetailsByUserIds).toHaveBeenCalled();
      expect(repository.findEmploymentInfoByUserIds).toHaveBeenCalled();
    });

    it("should fetch master config data for departments and designations", async () => {
      setupFindAllMocks();

      await service.findAllUsers({}, mockUserContext);

      expect(masterConfigService.findByCategoryCode).toHaveBeenCalledWith(
        "department",
        mockUserContext.organizationId,
        false,
      );
      expect(masterConfigService.findByCategoryCode).toHaveBeenCalledWith(
        "designation",
        mockUserContext.organizationId,
        false,
      );
    });

    it("should return empty result when searching by name returns no profiles", async () => {
      repository.searchProfiles.mockResolvedValue([]);

      const result = await service.findAllUsers({ name: "NonExistent" }, mockUserContext);

      expect(result.data).toHaveLength(0);
      expect(result.pagination.total).toBe(0);
      expect(repository.findUsers).not.toHaveBeenCalled();
    });

    it("should return empty result when findUsers returns empty", async () => {
      repository.findUsers.mockResolvedValue({ data: [], total: 0 } as any);

      const result = await service.findAllUsers({}, mockUserContext);

      expect(result.data).toHaveLength(0);
      expect(repository.findProfilesByUserIds).not.toHaveBeenCalled();
    });

    it("should search profiles by name and filter users", async () => {
      const matchingProfiles = [{ userId: mockUserId }];
      repository.searchProfiles.mockResolvedValue(matchingProfiles as any);
      repository.findUsers.mockResolvedValue({
        data: [mockUserDocument],
        total: 1,
      } as any);
      repository.findProfilesByUserIds.mockResolvedValue([
        mockProfileDocument,
      ] as any);
      repository.findBankDetailsByUserIds.mockResolvedValue([]);
      repository.findEmploymentInfoByUserIds.mockResolvedValue([]);
      masterConfigService.findByCategoryCode.mockResolvedValue([]);

      await service.findAllUsers({ name: "John" }, mockUserContext);

      expect(repository.searchProfiles).toHaveBeenCalledWith({
        name: "John",
        employeeId: undefined,
      });
      expect(repository.findUsers).toHaveBeenCalledWith(
        expect.any(Object),
        expect.any(Object),
        [mockUserId.toString()],
      );
    });

    it("should apply department filter when provided", async () => {
      setupFindAllMocks();

      await service.findAllUsers({ department: "507f1f77bcf86cd799439100" }, mockUserContext);

      expect(repository.findUsers).toHaveBeenCalledWith(
        expect.objectContaining({ department: "507f1f77bcf86cd799439100" }),
        expect.any(Object),
        undefined,
      );
    });

    it("should apply designation filter when provided", async () => {
      setupFindAllMocks();

      await service.findAllUsers({ designation: "507f1f77bcf86cd799439101" }, mockUserContext);

      expect(repository.findUsers).toHaveBeenCalledWith(
        expect.objectContaining({ designation: "507f1f77bcf86cd799439101" }),
        expect.any(Object),
        undefined,
      );
    });

    it("should fetch manager profiles when managers exist", async () => {
      const userWithManagers = {
        ...mockUserDocument,
        reportingManagerId: new Types.ObjectId("507f1f77bcf86cd799439020"),
        functionalManagerId: new Types.ObjectId("507f1f77bcf86cd799439021"),
      };
      repository.findUsers.mockResolvedValue({
        data: [userWithManagers],
        total: 1,
      } as any);
      repository.findProfilesByUserIds.mockResolvedValue([
        mockProfileDocument,
      ] as any);
      repository.findBankDetailsByUserIds.mockResolvedValue([]);
      repository.findEmploymentInfoByUserIds.mockResolvedValue([]);
      masterConfigService.findByCategoryCode.mockResolvedValue([]);

      await service.findAllUsers({}, mockUserContext);

      // Should be called twice - once for users, once for managers
      expect(repository.findProfilesByUserIds).toHaveBeenCalledTimes(2);
    });

    it("should map department and designation names from masterConfig", async () => {
      const deptId = new Types.ObjectId("507f1f77bcf86cd799439100");
      const desigId = new Types.ObjectId("507f1f77bcf86cd799439101");
      const userWithDeptDesig = {
        ...mockUserDocument,
        department: deptId,
        designation: desigId,
      };
      repository.findUsers.mockResolvedValue({
        data: [userWithDeptDesig],
        total: 1,
      } as any);
      repository.findProfilesByUserIds.mockResolvedValue([
        mockProfileDocument,
      ] as any);
      repository.findBankDetailsByUserIds.mockResolvedValue([]);
      repository.findEmploymentInfoByUserIds.mockResolvedValue([]);
      masterConfigService.findByCategoryCode.mockImplementation((category) => {
        if (category === "department") {
          return Promise.resolve([
            {
              _id: deptId,
              categoryCode: "department",
              displayName: "Engineering",
            },
          ]);
        }
        if (category === "designation") {
          return Promise.resolve([
            {
              _id: desigId,
              categoryCode: "designation",
              displayName: "Software Engineer",
            },
          ]);
        }
        return Promise.resolve([]);
      });

      const result = await service.findAllUsers({}, mockUserContext);

      expect(result.data[0].departmentName).toBe("Engineering");
      expect(result.data[0].designationName).toBe("Software Engineer");
    });
  });

  describe("findUserById", () => {
    const userId = "507f1f77bcf86cd799439011";

    // Extended mock data for detailed user response
    const mockAddressDocument = {
      _id: new Types.ObjectId(),
      userId: mockUserId,
      street: "123 Main Street",
      city: "Mumbai",
      state: "Maharashtra",
      zipCode: "400001",
      country: "India",
    };

    const mockEmergencyContactDocument = {
      _id: new Types.ObjectId(),
      userId: mockUserId,
      name: "Jane Doe",
      relationship: "Parent",
      phone: "9876543217",
    };

    const mockBankAccountDocument = {
      _id: new Types.ObjectId(),
      userId: mockUserId,
      accountHolderName: "John Doe",
      accountNumber: "1234567890",
      ifscCode: "HDFC0001234",
      bankName: "HDFC Bank",
      branchName: "Mumbai Branch",
    };

    const mockEmploymentInfoDocument = {
      _id: new Types.ObjectId(),
      userId: mockUserId,
      joinDate: new Date("2024-01-15"),
      workLocation: "Mumbai Office",
      employmentType: new Types.ObjectId(),
      workMode: new Types.ObjectId(),
    };

    const mockEducationDocument = {
      _id: new Types.ObjectId(),
      userId: mockUserId,
      institutionName: "MIT",
      discipline: "Computer Science",
      startDate: new Date("2016-07-01"),
      endDate: new Date("2020-06-30"),
      grade: "A",
      percentage: 85.5,
    };

    const mockPreviousEmploymentDocument = {
      _id: new Types.ObjectId(),
      userId: mockUserId,
      employerName: "Google",
      designation: "Software Engineer",
      startDate: new Date("2020-07-01"),
      endDate: new Date("2023-12-31"),
      annualCTC: 2500000,
      reasonForLeaving: "Better opportunity",
    };

    beforeEach(() => {
      repository.findAddressByUserId = jest
        .fn()
        .mockResolvedValue(mockAddressDocument);
      repository.findEmergencyContactByUserId = jest
        .fn()
        .mockResolvedValue(mockEmergencyContactDocument);
      repository.findBankDetailsByUserId = jest
        .fn()
        .mockResolvedValue(mockBankAccountDocument);
      repository.findEmploymentInfoByUserId = jest
        .fn()
        .mockResolvedValue(mockEmploymentInfoDocument);
      repository.findEducationByUserId = jest
        .fn()
        .mockResolvedValue([mockEducationDocument]);
      repository.findPreviousEmploymentsByUserId = jest
        .fn()
        .mockResolvedValue([mockPreviousEmploymentDocument]);
    });

    it("should return comprehensive user details successfully", async () => {
      repository.findUserById.mockResolvedValue(mockUserDocument as any);
      repository.findProfileByUserId.mockResolvedValue(
        mockProfileDocument as any,
      );

      const result = await service.findUserById(userId);

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe(userId);
      expect(result.data?.email).toBe(mockUserDocument.email);
      expect(result.data?.firstName).toBe("John");
      expect(result.data?.lastName).toBe("Doe");
      expect(result.message).toBe("User retrieved successfully");
    });

    it("should throw NotFoundException if user not found", async () => {
      repository.findUserById.mockResolvedValue(null);

      await expect(service.findUserById(userId)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.findUserById(userId)).rejects.toThrow(
        `User with ID ${userId} not found`,
      );
    });

    it("should include profile data in response", async () => {
      repository.findUserById.mockResolvedValue(mockUserDocument as any);
      repository.findProfileByUserId.mockResolvedValue(
        mockProfileDocument as any,
      );

      const result = await service.findUserById(userId);

      expect(result.data?.firstName).toBe("John");
      expect(result.data?.lastName).toBe("Doe");
      expect(result.data?.employeeId).toBe("EMP001");
    });

    it("should include address data in response", async () => {
      repository.findUserById.mockResolvedValue(mockUserDocument as any);
      repository.findProfileByUserId.mockResolvedValue(
        mockProfileDocument as any,
      );

      const result = await service.findUserById(userId);

      expect(result.data?.address).toBeDefined();
      expect(result.data?.address?.street).toBe("123 Main Street");
      expect(result.data?.address?.city).toBe("Mumbai");
    });

    it("should include emergency contact in response", async () => {
      repository.findUserById.mockResolvedValue(mockUserDocument as any);
      repository.findProfileByUserId.mockResolvedValue(
        mockProfileDocument as any,
      );

      const result = await service.findUserById(userId);

      expect(result.data?.emergencyContact).toBeDefined();
      expect(result.data?.emergencyContact?.name).toBe("Jane Doe");
      expect(result.data?.emergencyContact?.phone).toBe("9876543217");
    });

    it("should include bank details in response", async () => {
      repository.findUserById.mockResolvedValue(mockUserDocument as any);
      repository.findProfileByUserId.mockResolvedValue(
        mockProfileDocument as any,
      );

      const result = await service.findUserById(userId);

      expect(result.data?.bankDetails).toBeDefined();
      expect(result.data?.bankDetails?.accountHolderName).toBe("John Doe");
      expect(result.data?.bankDetails?.bankName).toBe("HDFC Bank");
    });

    it("should include employment info in response", async () => {
      repository.findUserById.mockResolvedValue(mockUserDocument as any);
      repository.findProfileByUserId.mockResolvedValue(
        mockProfileDocument as any,
      );

      const result = await service.findUserById(userId);

      expect(result.data?.joinDate).toBe("2024-01-15");
      expect(result.data?.workLocation).toBe("Mumbai Office");
    });

    it("should include education details in response", async () => {
      repository.findUserById.mockResolvedValue(mockUserDocument as any);
      repository.findProfileByUserId.mockResolvedValue(
        mockProfileDocument as any,
      );

      const result = await service.findUserById(userId);

      expect(result.data?.educationDetails).toBeDefined();
      expect(result.data?.educationDetails?.length).toBe(1);
      expect(result.data?.educationDetails?.[0]?.institutionName).toBe("MIT");
    });

    it("should include previous employments in response", async () => {
      repository.findUserById.mockResolvedValue(mockUserDocument as any);
      repository.findProfileByUserId.mockResolvedValue(
        mockProfileDocument as any,
      );

      const result = await service.findUserById(userId);

      expect(result.data?.previousEmployments).toBeDefined();
      expect(result.data?.previousEmployments?.length).toBe(1);
      expect(result.data?.previousEmployments?.[0]?.employerName).toBe(
        "Google",
      );
    });

    it("should pass populate options to repository", async () => {
      repository.findUserById.mockResolvedValue(mockUserDocument as any);
      repository.findProfileByUserId.mockResolvedValue(null);

      await service.findUserById(userId, { populate: ["roleId"] });

      expect(repository.findUserById).toHaveBeenCalledWith(userId, {
        populate: ["roleId"],
      });
    });

    it("should fetch all related data in parallel", async () => {
      repository.findUserById.mockResolvedValue(mockUserDocument as any);
      repository.findProfileByUserId.mockResolvedValue(
        mockProfileDocument as any,
      );

      await service.findUserById(userId);

      expect(repository.findProfileByUserId).toHaveBeenCalledWith(userId);
      expect(repository.findAddressByUserId).toHaveBeenCalledWith(userId);
      expect(repository.findEmergencyContactByUserId).toHaveBeenCalledWith(
        userId,
      );
      expect(repository.findBankDetailsByUserId).toHaveBeenCalledWith(userId);
      expect(repository.findEmploymentInfoByUserId).toHaveBeenCalledWith(
        userId,
      );
      expect(repository.findEducationByUserId).toHaveBeenCalledWith(userId);
      expect(repository.findPreviousEmploymentsByUserId).toHaveBeenCalledWith(
        userId,
      );
    });
  });

  describe("updateUser", () => {
    const userId = "507f1f77bcf86cd799439011";

    beforeEach(() => {
      repository.findUserById.mockResolvedValue(mockUserDocument as any);
      repository.findProfileByUserId.mockResolvedValue(
        mockProfileDocument as any,
      );
      repository.updateUser = jest.fn().mockResolvedValue(mockUserDocument);
      repository.updateProfile = jest
        .fn()
        .mockResolvedValue(mockProfileDocument);
      repository.upsertAddress = jest.fn().mockResolvedValue({});
      repository.upsertEmergencyContact = jest.fn().mockResolvedValue({});
      repository.upsertBankDetails = jest.fn().mockResolvedValue({});
      repository.findEmploymentInfoByUserId = jest.fn().mockResolvedValue(null);
      repository.createEmploymentInfo = jest.fn().mockResolvedValue({});
      repository.updateEmploymentInfo = jest.fn().mockResolvedValue({});
      repository.updateEducation = jest.fn().mockResolvedValue({});
      repository.createEducation = jest.fn().mockResolvedValue({});
      repository.updatePreviousEmployment = jest.fn().mockResolvedValue({});
      repository.createPreviousEmployment = jest.fn().mockResolvedValue({});
      repository.findAddressByUserId = jest.fn().mockResolvedValue(null);
      repository.findEmergencyContactByUserId = jest
        .fn()
        .mockResolvedValue(null);
      repository.findBankDetailsByUserId = jest.fn().mockResolvedValue(null);
      repository.findEducationByUserId = jest.fn().mockResolvedValue([]);
      repository.findPreviousEmploymentsByUserId = jest
        .fn()
        .mockResolvedValue([]);
      masterConfigService.getEmploymentStatusId.mockResolvedValue(new Types.ObjectId());
    });

    it("should throw NotFoundException if user not found", async () => {
      repository.findUserById.mockResolvedValue(null);

      await expect(service.updateUser(userId, {}, mockUserContext)).rejects.toThrow(
        NotFoundException,
      );
    });

    it("should update user core fields", async () => {
      const updateDto = { email: "new@email.com" };

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.updateUser).toHaveBeenCalledWith(
        userId,
        expect.objectContaining({
          email: "new@email.com",
        }),
      );
    });

    it("should update profile fields", async () => {
      const updateDto = { firstName: "NewName", lastName: "NewLast" };

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.updateProfile).toHaveBeenCalledWith(
        userId,
        expect.objectContaining({
          firstName: "NewName",
          lastName: "NewLast",
        }),
      );
    });

    it("should upsert address when provided", async () => {
      const updateDto = {
        address: {
          street: "123 New St",
          city: "New City",
          state: "NS",
          country: "India",
        },
      };

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.upsertAddress).toHaveBeenCalled();
    });

    it("should upsert emergency contact when provided", async () => {
      const updateDto = {
        emergencyContact: {
          name: "John",
          relationship: "Spouse",
          phone: "1234567890",
        },
      };

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.upsertEmergencyContact).toHaveBeenCalled();
    });

    it("should upsert bank details when provided", async () => {
      const updateDto = {
        bankDetails: {
          accountHolderName: "John",
          accountNumber: "123",
          ifscCode: "HDFC",
          bankName: "HDFC",
        },
      };

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.upsertBankDetails).toHaveBeenCalled();
    });

    it("should create employment info if not exists", async () => {
      repository.findEmploymentInfoByUserId.mockResolvedValue(null);
      const updateDto = { joinDate: "2024-01-01" };

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.createEmploymentInfo).toHaveBeenCalled();
    });

    it("should update employment info if exists", async () => {
      repository.findEmploymentInfoByUserId.mockResolvedValue({
        userId: mockUserId,
      } as any);
      const updateDto = { joinDate: "2024-01-01" };

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.updateEmploymentInfo).toHaveBeenCalled();
    });

    it("should update existing education records", async () => {
      const updateDto = {
        educationDetails: [{ id: "edu123", institutionName: "MIT" }],
      };

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.updateEducation).toHaveBeenCalledWith(
        "edu123",
        expect.any(Object),
      );
    });

    it("should create new education records", async () => {
      const updateDto = {
        educationDetails: [{ institutionName: "MIT", discipline: "CS" }],
      };

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.createEducation).toHaveBeenCalled();
    });

    it("should update existing previous employment records", async () => {
      const updateDto = {
        previousEmployments: [{ id: "emp123", employerName: "Google" }],
      };

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.updatePreviousEmployment).toHaveBeenCalledWith(
        "emp123",
        expect.any(Object),
      );
    });

    it("should create new previous employment records", async () => {
      const updateDto = {
        previousEmployments: [
          { employerName: "Google", designation: "Engineer" },
        ],
      };

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.createPreviousEmployment).toHaveBeenCalled();
    });

    it("should throw ConflictException if email already exists", async () => {
      const updateDto = { email: "existing@email.com" };
      repository.emailExists.mockResolvedValue(true);

      await expect(service.updateUser(userId, updateDto, mockUserContext)).rejects.toThrow(
        ConflictException,
      );
    });

    it("should throw ConflictException if workEmail already exists", async () => {
      const updateDto = { workEmail: "existing@work.com" };
      repository.emailExists.mockResolvedValue(true);

      await expect(service.updateUser(userId, updateDto, mockUserContext)).rejects.toThrow(
        ConflictException,
      );
    });

    it("should throw ConflictException if employeeId already exists", async () => {
      const updateDto = { employeeId: "EMP999" };
      repository.findProfileByUserId.mockResolvedValue({
        employeeId: "EMP001",
      } as any);
      repository.findProfileByEmployeeId.mockResolvedValue({
        userId: new Types.ObjectId(),
      } as any);

      await expect(service.updateUser(userId, updateDto, mockUserContext)).rejects.toThrow(
        ConflictException,
      );
    });

    it("should throw NotFoundException if reporting manager is not active", async () => {
      const updateDto = { reportingManager: "507f1f77bcf86cd799439050" };
      repository.isActiveUser.mockResolvedValue(false);

      await expect(service.updateUser(userId, updateDto, mockUserContext)).rejects.toThrow(
        NotFoundException,
      );
    });

    it("should throw NotFoundException if functional manager is not active", async () => {
      const updateDto = { functionalManager: "507f1f77bcf86cd799439051" };
      repository.isActiveUser.mockResolvedValue(false);

      await expect(service.updateUser(userId, updateDto, mockUserContext)).rejects.toThrow(
        NotFoundException,
      );
    });

    it("should throw NotFoundException if roleId is not active", async () => {
      const updateDto = { roleId: "507f1f77bcf86cd799439052" };
      repository.isActiveRole.mockResolvedValue(false);

      await expect(service.updateUser(userId, updateDto, mockUserContext)).rejects.toThrow(
        NotFoundException,
      );
    });

    it("should throw NotFoundException if department is invalid", async () => {
      const updateDto = { department: "507f1f77bcf86cd799439053" };
      masterConfigService.isActiveMasterConfig.mockResolvedValue(false);

      await expect(service.updateUser(userId, updateDto, mockUserContext)).rejects.toThrow(
        NotFoundException,
      );
    });

    it("should throw NotFoundException if designation is invalid", async () => {
      const updateDto = { designation: "507f1f77bcf86cd799439054" };
      repository.emailExists.mockResolvedValue(false);
      masterConfigService.isActiveMasterConfig.mockResolvedValue(false);

      await expect(service.updateUser(userId, updateDto, mockUserContext)).rejects.toThrow(
        NotFoundException,
      );
    });

    it("should not update user if no core fields provided", async () => {
      const updateDto = {}; // Empty update
      repository.emailExists.mockResolvedValue(false);

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.updateUser).not.toHaveBeenCalled();
    });

    it("should not update profile if no profile fields provided", async () => {
      const updateDto = { status: UserStatus.ACTIVE }; // Only core field that doesn't trigger email check
      repository.emailExists.mockResolvedValue(false);

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.updateProfile).not.toHaveBeenCalled();
    });

    it("should not update employment info if no employment fields provided", async () => {
      const updateDto = { status: UserStatus.ACTIVE }; // No employment fields
      repository.emailExists.mockResolvedValue(false);

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.createEmploymentInfo).not.toHaveBeenCalled();
      expect(repository.updateEmploymentInfo).not.toHaveBeenCalled();
    });

    it("should skip education records without institutionName", async () => {
      const updateDto = {
        educationDetails: [{ discipline: "CS" }], // No institutionName
      };

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.createEducation).not.toHaveBeenCalled();
    });

    it("should skip previous employment records without employerName", async () => {
      const updateDto = {
        previousEmployments: [{ designation: "Engineer" }], // No employerName
      };

      await service.updateUser(userId, updateDto, mockUserContext);

      expect(repository.createPreviousEmployment).not.toHaveBeenCalled();
    });
  });

  describe("deleteUser", () => {
    const userId = "507f1f77bcf86cd799439011";

    beforeEach(() => {
      repository.deleteAllUserData = jest.fn().mockResolvedValue(true);
    });

    it("should delete user successfully", async () => {
      repository.findUserById.mockResolvedValue(mockUserDocument as any);

      const result = await service.deleteUser(userId);

      expect(result.success).toBe(true);
      expect(result.data?.deleted).toBe(true);
      expect(repository.deleteAllUserData).toHaveBeenCalledWith(userId);
    });

    it("should throw NotFoundException if user not found", async () => {
      repository.findUserById.mockResolvedValue(null);

      await expect(service.deleteUser(userId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe("getUsersForFilter", () => {
    const mockActiveUsers = [
      { _id: mockUserId },
      { _id: new Types.ObjectId("507f1f77bcf86cd799439012") },
    ];

    const mockProfiles = [
      {
        _id: mockProfileId,
        userId: mockUserId,
        firstName: "John",
        lastName: "Doe",
        get: jest.fn().mockReturnValue("John Doe"),
      },
      {
        _id: new Types.ObjectId(),
        userId: new Types.ObjectId("507f1f77bcf86cd799439012"),
        firstName: "Jane",
        lastName: "Smith",
        get: jest.fn().mockReturnValue("Jane Smith"),
      },
    ];

    it("should return users with id and fullName for active users only", async () => {
      repository.findUsersForFilter.mockResolvedValue(mockActiveUsers as any);
      repository.findProfilesByUserIds.mockResolvedValue(mockProfiles as any);

      const result = await service.getUsersForFilter();

      expect(result).toHaveLength(2);
      expect(result[0]).toHaveProperty("id");
      expect(result[0]).toHaveProperty("fullName");
      expect(repository.findUsersForFilter).toHaveBeenCalledWith({
        includeInactive: false,
        select: ["_id"],
      });
    });

    it("should return empty array when no users found", async () => {
      repository.findUsersForFilter.mockResolvedValue([]);

      const result = await service.getUsersForFilter();

      expect(result).toEqual([]);
      expect(repository.findProfilesByUserIds).not.toHaveBeenCalled();
    });

    it("should include inactive users when includeInactive is true", async () => {
      repository.findUsersForFilter.mockResolvedValue(mockActiveUsers as any);
      repository.findProfilesByUserIds.mockResolvedValue(mockProfiles as any);

      await service.getUsersForFilter(true);

      expect(repository.findUsersForFilter).toHaveBeenCalledWith({
        includeInactive: true,
        select: ["_id"],
      });
    });

    it("should use virtual fullName from profile schema", async () => {
      repository.findUsersForFilter.mockResolvedValue(mockActiveUsers as any);
      repository.findProfilesByUserIds.mockResolvedValue(mockProfiles as any);

      const result = await service.getUsersForFilter();

      expect(mockProfiles[0].get).toHaveBeenCalledWith("fullName");
      expect(result[0].fullName).toBe("John Doe");
    });

    it('should return "Unknown" when profile not found', async () => {
      const usersWithMissingProfile = [
        { _id: new Types.ObjectId("507f1f77bcf86cd799439099") },
      ];
      repository.findUsersForFilter.mockResolvedValue(
        usersWithMissingProfile as any,
      );
      repository.findProfilesByUserIds.mockResolvedValue([]); // No profiles found

      const result = await service.getUsersForFilter();

      expect(result[0].fullName).toBe("Unknown");
    });

    it("should fetch profiles for all returned user IDs", async () => {
      repository.findUsersForFilter.mockResolvedValue(mockActiveUsers as any);
      repository.findProfilesByUserIds.mockResolvedValue(mockProfiles as any);

      await service.getUsersForFilter();

      expect(repository.findProfilesByUserIds).toHaveBeenCalledWith(
        mockActiveUsers.map((u) => u._id),
      );
    });

    it("should convert ObjectId to string for id field", async () => {
      repository.findUsersForFilter.mockResolvedValue(mockActiveUsers as any);
      repository.findProfilesByUserIds.mockResolvedValue(mockProfiles as any);

      const result = await service.getUsersForFilter();

      expect(typeof result[0].id).toBe("string");
      expect(result[0].id).toBe(mockUserId.toString());
    });
  });
});
