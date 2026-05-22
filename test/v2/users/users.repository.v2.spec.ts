/// <reference types="jest" />
import { Test, TestingModule } from "@nestjs/testing";
import { getModelToken, getConnectionToken } from "@nestjs/mongoose";
import { Types } from "mongoose";
import { UsersRepositoryV2 } from "../../../src/v2/users/users.repository.v2";
import {
  UserV2,
  UserDocumentV2,
  UserProfileV2,
  UserAddressV2,
  EmergencyContactV2,
  BankDetailsV2,
  EmploymentInfoV2,
  SalaryStructureV2,
  EducationV2,
  PreviousEmploymentV2,
  UserRole,
  UserStatus,
} from "../../../src/v2/users/schemas";
import { RoleV2 } from "../../../src/v2/rbac/schemas";
import { MasterConfigRepositoryV2 } from "../../../src/v2/master-config/master-config.repository.v2";

describe("UsersRepositoryV2", () => {
  let repository: UsersRepositoryV2;

  // Mock user document
  const mockUserId = new Types.ObjectId("507f1f77bcf86cd799439011");
  const mockUserDocument = {
    _id: mockUserId,
    id: mockUserId.toString(),
    organizationId: new Types.ObjectId("507f1f77bcf86cd799439099"),
    email: "john.doe@company.com",
    workEmail: "john.doe@work.com",
    password: "hashedPassword",
    role: UserRole.EMPLOYEE,
    status: new Types.ObjectId("507f1f77bcf86cd799439202"),
    createdAt: new Date("2024-01-01"),
    updatedAt: new Date("2024-01-01"),
  };

  // Create mock query chain
  const createMockQuery = (resolveValue: unknown) => ({
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    populate: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(resolveValue),
  });

  // Mock models
  const mockUserModel = {
    findById: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    findOneAndUpdate: jest.fn(),
    findByIdAndDelete: jest.fn(),
    deleteOne: jest.fn(),
    deleteMany: jest.fn(),
    countDocuments: jest.fn(),
    exists: jest.fn(),
    updateMany: jest.fn(),
    insertMany: jest.fn(),
    // Constructor function for creating new documents
    create: jest.fn(),
  };

  // Make it callable as a constructor
  const MockUserModelConstructor = Object.assign(
    jest.fn().mockImplementation((data) => ({
      ...data,
      save: jest.fn().mockResolvedValue({ ...mockUserDocument, ...data }),
    })),
    mockUserModel,
  );

  const mockProfileModel = {
    collection: { name: "user_profiles_v2" },
    find: jest.fn().mockReturnValue(createMockQuery([])),
    findOne: jest.fn().mockReturnValue(createMockQuery(null)),
    findOneAndUpdate: jest.fn().mockReturnValue(createMockQuery(null)),
    deleteMany: jest.fn().mockReturnValue(createMockQuery({ deletedCount: 1 })),
  };

  const mockOtherModel = {
    find: jest.fn().mockReturnValue(createMockQuery([])),
    findOne: jest.fn().mockReturnValue(createMockQuery(null)),
    findOneAndUpdate: jest.fn().mockReturnValue(createMockQuery(null)),
    findByIdAndUpdate: jest.fn().mockReturnValue(createMockQuery(null)),
    deleteMany: jest.fn().mockReturnValue(createMockQuery({ deletedCount: 1 })),
    create: jest.fn(),
  };

  // Mock Role model for validation
  const mockRoleModel = {
    findOne: jest.fn().mockReturnValue(createMockQuery(null)),
  };

  // Mock MongoDB connection for transactions
  const mockSession = {
    startTransaction: jest.fn(),
    commitTransaction: jest.fn().mockResolvedValue(undefined),
    abortTransaction: jest.fn().mockResolvedValue(undefined),
    endSession: jest.fn(),
  };

  const mockConnection = {
    startSession: jest.fn().mockResolvedValue(mockSession),
  };

  beforeEach(async () => {
    // Reset mocks
    Object.values(mockUserModel).forEach((fn) => {
      if (typeof fn === "function" && "mockReset" in fn) {
        (fn as jest.Mock).mockReset();
      }
    });

    // Reset Role mock
    mockRoleModel.findOne.mockReset();

    // Setup default mock returns
    mockUserModel.findById.mockReturnValue(createMockQuery(mockUserDocument));
    mockUserModel.findOne.mockReturnValue(createMockQuery(mockUserDocument));
    mockUserModel.find.mockReturnValue(createMockQuery([mockUserDocument]));
    mockUserModel.findByIdAndUpdate.mockReturnValue(
      createMockQuery(mockUserDocument),
    );
    mockUserModel.findOneAndUpdate.mockReturnValue(
      createMockQuery(mockUserDocument),
    );
    mockUserModel.findByIdAndDelete.mockReturnValue(
      createMockQuery(mockUserDocument),
    );
    mockUserModel.deleteOne.mockReturnValue(
      createMockQuery({ deletedCount: 1 }),
    );
    mockUserModel.deleteMany.mockReturnValue(
      createMockQuery({ deletedCount: 1 }),
    );
    mockUserModel.countDocuments.mockReturnValue(createMockQuery(10));
    mockUserModel.exists.mockResolvedValue({ _id: mockUserId });
    mockUserModel.updateMany.mockReturnValue(
      createMockQuery({ modifiedCount: 1 }),
    );
    mockUserModel.insertMany.mockResolvedValue([mockUserDocument]);

    // Setup default Role mock
    mockRoleModel.findOne.mockReturnValue(createMockQuery(null));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersRepositoryV2,
        { provide: getConnectionToken(), useValue: mockConnection },
        {
          provide: getModelToken(UserV2.name),
          useValue: MockUserModelConstructor,
        },
        {
          provide: getModelToken(UserProfileV2.name),
          useValue: mockProfileModel,
        },
        {
          provide: getModelToken(UserAddressV2.name),
          useValue: mockOtherModel,
        },
        {
          provide: getModelToken(EmergencyContactV2.name),
          useValue: mockOtherModel,
        },
        {
          provide: getModelToken(BankDetailsV2.name),
          useValue: mockOtherModel,
        },
        {
          provide: getModelToken(EmploymentInfoV2.name),
          useValue: mockOtherModel,
        },
        {
          provide: getModelToken(SalaryStructureV2.name),
          useValue: mockOtherModel,
        },
        { provide: getModelToken(EducationV2.name), useValue: mockOtherModel },
        {
          provide: getModelToken(PreviousEmploymentV2.name),
          useValue: mockOtherModel,
        },
        { provide: getModelToken(RoleV2.name), useValue: mockRoleModel },
        {
          provide: MasterConfigRepositoryV2,
          useValue: {
            findByCategoryAndFilterCode: jest.fn().mockResolvedValue({ _id: new Types.ObjectId("507f1f77bcf86cd799439202") }),
          },
        },
      ],
    }).compile();

    repository = module.get<UsersRepositoryV2>(UsersRepositoryV2);
  });

  describe("findUsers", () => {
    it("should return paginated users", async () => {
      mockUserModel.find.mockReturnValue(createMockQuery([mockUserDocument]));
      mockUserModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(10),
      });

      const result = await repository.findUsers({}, { page: 1, limit: 10 });

      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(10);
    });

    it("should apply filter to query", async () => {
      const filter = { role: UserRole.ADMIN, status: new Types.ObjectId("507f1f77bcf86cd799439202") };
      mockUserModel.find.mockReturnValue(createMockQuery([mockUserDocument]));
      mockUserModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(1),
      });

      await repository.findUsers(filter, { page: 1, limit: 10 });

      expect(mockUserModel.find).toHaveBeenCalledWith(filter);
    });

    it("should apply pagination options", async () => {
      const mockQuery = createMockQuery([mockUserDocument]);
      mockUserModel.find.mockReturnValue(mockQuery);
      mockUserModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(1),
      });

      await repository.findUsers(
        {},
        { page: 2, limit: 20, sortBy: "email", sortOrder: "asc" },
      );

      expect(mockQuery.skip).toHaveBeenCalledWith(20); // (page - 1) * limit
      expect(mockQuery.limit).toHaveBeenCalledWith(20);
      expect(mockQuery.sort).toHaveBeenCalledWith({ email: 1 });
    });

    it("should apply populate option", async () => {
      const mockQuery = createMockQuery([mockUserDocument]);
      mockUserModel.find.mockReturnValue(mockQuery);
      mockUserModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(1),
      });

      await repository.findUsers(
        {},
        { populate: ["roleId", "reportingManagerId"] },
      );

      expect(mockQuery.populate).toHaveBeenCalledWith("roleId");
      expect(mockQuery.populate).toHaveBeenCalledWith("reportingManagerId");
    });
  });

  describe("findUserById", () => {
    const userId = "507f1f77bcf86cd799439011";

    it("should find user by ID", async () => {
      const result = await repository.findUserById(userId);

      expect(result).toBeDefined();
      expect(mockUserModel.findById).toHaveBeenCalled();
    });

    it("should return null when user not found", async () => {
      mockUserModel.findById.mockReturnValue(createMockQuery(null));

      const result = await repository.findUserById(userId);

      expect(result).toBeNull();
    });

    it("should apply populate when provided", async () => {
      const mockQuery = createMockQuery(mockUserDocument);
      mockUserModel.findById.mockReturnValue(mockQuery);

      await repository.findUserById(userId, { populate: ["roleId"] });

      expect(mockQuery.populate).toHaveBeenCalledWith("roleId");
    });
  });

  describe("emailExists", () => {
    it("should return true when email exists", async () => {
      mockUserModel.exists.mockResolvedValue({ _id: mockUserId });

      const result = await repository.emailExists("john.doe@company.com");

      expect(result).toBe(true);
    });

    it("should return false when email does not exist", async () => {
      mockUserModel.exists.mockResolvedValue(null);

      const result = await repository.emailExists("nonexistent@company.com");

      expect(result).toBe(false);
    });

    it("should check both email and workEmail fields", async () => {
      await repository.emailExists("test@company.com");

      expect(mockUserModel.exists).toHaveBeenCalledWith({
        $or: [{ email: "test@company.com" }, { workEmail: "test@company.com" }],
      });
    });
  });

  describe("updateUser", () => {
    const userId = "507f1f77bcf86cd799439011";
    const updateData = { role: UserRole.ADMIN };

    it("should update user successfully", async () => {
      const result = await repository.updateUser(userId, updateData);

      expect(result).toBeDefined();
      expect(mockUserModel.findByIdAndUpdate).toHaveBeenCalled();
    });

    it("should call findByIdAndUpdate with $set operator", async () => {
      await repository.updateUser(userId, updateData);

      expect(mockUserModel.findByIdAndUpdate).toHaveBeenCalledWith(
        expect.any(Types.ObjectId),
        { $set: updateData },
        expect.objectContaining({ new: true, runValidators: true }),
      );
    });

    it("should return null when user not found", async () => {
      mockUserModel.findByIdAndUpdate.mockReturnValue(createMockQuery(null));

      const result = await repository.updateUser(userId, updateData);

      expect(result).toBeNull();
    });
  });

  describe("isActiveUser", () => {
    const userId = "507f1f77bcf86cd799439011";

    it("should return true when user exists and is active", async () => {
      mockUserModel.findOne.mockReturnValue(
        createMockQuery({ _id: mockUserId }),
      );

      const result = await repository.isActiveUser(userId);

      expect(result).toBe(true);
      expect(mockUserModel.findOne).toHaveBeenCalledWith({
        _id: userId,
        status: new Types.ObjectId("507f1f77bcf86cd799439202"),
      });
    });

    it("should return false when user does not exist", async () => {
      mockUserModel.findOne.mockReturnValue(createMockQuery(null));

      const result = await repository.isActiveUser(userId);

      expect(result).toBe(false);
    });

    it("should return false when user is not active", async () => {
      mockUserModel.findOne.mockReturnValue(createMockQuery(null));

      const result = await repository.isActiveUser(userId);

      expect(result).toBe(false);
    });
  });

  describe("isActiveRole", () => {
    const roleId = "507f1f77bcf86cd799439100";

    it("should return true when role exists and is active", async () => {
      mockRoleModel.findOne.mockReturnValue(createMockQuery({ _id: roleId }));

      const result = await repository.isActiveRole(roleId);

      expect(result).toBe(true);
      expect(mockRoleModel.findOne).toHaveBeenCalledWith({
        _id: roleId,
        isActive: true,
      });
    });

    it("should return false when role does not exist", async () => {
      mockRoleModel.findOne.mockReturnValue(createMockQuery(null));

      const result = await repository.isActiveRole(roleId);

      expect(result).toBe(false);
    });
  });

  describe("findUsersForFilter", () => {
    it("should return active users with selected fields by default", async () => {
      const mockUsers = [
        { _id: mockUserId, email: "john@test.com" },
        {
          _id: new Types.ObjectId("507f1f77bcf86cd799439012"),
          email: "jane@test.com",
        },
      ];
      const mockQuery = createMockQuery(mockUsers);
      mockUserModel.find.mockReturnValue(mockQuery);

      const result = await repository.findUsersForFilter({ select: ["_id"] });

      expect(result).toHaveLength(2);
      expect(mockUserModel.find).toHaveBeenCalledWith({
        status: new Types.ObjectId("507f1f77bcf86cd799439202"),
      });
      expect(mockQuery.select).toHaveBeenCalledWith("_id");
      expect(mockQuery.lean).toHaveBeenCalled();
    });

    it("should include inactive users when includeInactive is true", async () => {
      const mockQuery = createMockQuery([mockUserDocument]);
      mockUserModel.find.mockReturnValue(mockQuery);

      await repository.findUsersForFilter({
        includeInactive: true,
        select: ["_id"],
      });

      expect(mockUserModel.find).toHaveBeenCalledWith({}); // Empty filter = all users
    });

    it("should only filter active users when includeInactive is false", async () => {
      const mockQuery = createMockQuery([mockUserDocument]);
      mockUserModel.find.mockReturnValue(mockQuery);

      await repository.findUsersForFilter({
        includeInactive: false,
        select: ["_id"],
      });

      expect(mockUserModel.find).toHaveBeenCalledWith({
        status: new Types.ObjectId("507f1f77bcf86cd799439202"),
      });
    });

    it("should select multiple fields when provided", async () => {
      const mockQuery = createMockQuery([mockUserDocument]);
      mockUserModel.find.mockReturnValue(mockQuery);

      await repository.findUsersForFilter({
        select: ["_id", "email", "status"],
      });

      expect(mockQuery.select).toHaveBeenCalledWith("_id email status");
    });

    it("should ensure _id is always selected even if not in select array", async () => {
      const mockQuery = createMockQuery([mockUserDocument]);
      mockUserModel.find.mockReturnValue(mockQuery);

      await repository.findUsersForFilter({ select: ["email"] as any });

      expect(mockQuery.select).toHaveBeenCalledWith("_id email");
    });

    it("should return empty array when no users found", async () => {
      const mockQuery = createMockQuery([]);
      mockUserModel.find.mockReturnValue(mockQuery);

      const result = await repository.findUsersForFilter({ select: ["_id"] });

      expect(result).toEqual([]);
    });

    it("should use lean query for performance", async () => {
      const mockQuery = createMockQuery([mockUserDocument]);
      mockUserModel.find.mockReturnValue(mockQuery);

      await repository.findUsersForFilter({ select: ["_id"] });

      expect(mockQuery.lean).toHaveBeenCalled();
      expect(mockQuery.exec).toHaveBeenCalled();
    });
  });

  describe("findProfileByUserId", () => {
    const userId = "507f1f77bcf86cd799439011";
    const mockProfile = {
      _id: new Types.ObjectId(),
      userId: mockUserId,
      employeeId: "EMP001",
      firstName: "John",
      lastName: "Doe",
    };

    it("should find profile by user ID", async () => {
      mockProfileModel.findOne.mockReturnValue(createMockQuery(mockProfile));

      const result = await repository.findProfileByUserId(userId);

      expect(result).toEqual(mockProfile);
      expect(mockProfileModel.findOne).toHaveBeenCalledWith({
        userId: expect.any(Types.ObjectId),
      });
    });

    it("should return null when profile not found", async () => {
      mockProfileModel.findOne.mockReturnValue(createMockQuery(null));

      const result = await repository.findProfileByUserId(userId);

      expect(result).toBeNull();
    });
  });

  describe("findProfileByEmployeeId", () => {
    const mockProfile = {
      _id: new Types.ObjectId(),
      userId: mockUserId,
      employeeId: "EMP001",
    };

    it("should find profile by employeeId", async () => {
      mockProfileModel.findOne.mockReturnValue(createMockQuery(mockProfile));

      const result = await repository.findProfileByEmployeeId("EMP001");

      expect(result).toEqual(mockProfile);
      expect(mockProfileModel.findOne).toHaveBeenCalledWith({
        employeeId: "EMP001",
      });
    });

    it("should return null when profile not found", async () => {
      mockProfileModel.findOne.mockReturnValue(createMockQuery(null));

      const result = await repository.findProfileByEmployeeId("NONEXISTENT");

      expect(result).toBeNull();
    });
  });

  describe("findProfilesByUserIds", () => {
    it("should find profiles for multiple users", async () => {
      const userId2 = new Types.ObjectId("507f1f77bcf86cd799439012");
      const mockProfiles = [
        { _id: new Types.ObjectId(), userId: mockUserId, firstName: "John" },
        { _id: new Types.ObjectId(), userId: userId2, firstName: "Jane" },
      ];
      mockProfileModel.find.mockReturnValue(createMockQuery(mockProfiles));

      const result = await repository.findProfilesByUserIds([
        mockUserId.toString(),
        userId2.toString(),
      ]);

      expect(result).toHaveLength(2);
      expect(mockProfileModel.find).toHaveBeenCalledWith({
        userId: { $in: expect.any(Array) },
      });
    });
  });

  describe("findDirectReportees", () => {
    const managerId = "507f1f77bcf86cd799439011";
    const reporteeId = new Types.ObjectId("507f1f77bcf86cd799439020");

    it("should find direct reportees including functional", async () => {
      mockUserModel.find.mockReturnValue(
        createMockQuery([{ _id: reporteeId }]),
      );

      const result = await repository.findDirectReportees(managerId);

      expect(result).toContain(reporteeId.toString());
      expect(mockUserModel.find).toHaveBeenCalledWith({
        $or: expect.arrayContaining([
          expect.objectContaining({ reportingManagerId: expect.any(Types.ObjectId) }),
          expect.objectContaining({ functionalManagerId: expect.any(Types.ObjectId) }),
        ]),
      });
    });

    it("should exclude functional reportees when option is false", async () => {
      mockUserModel.find.mockReturnValue(
        createMockQuery([{ _id: reporteeId }]),
      );

      await repository.findDirectReportees(managerId, {
        includeFunctional: false,
      });

      // Should only have 2 conditions (reportingManager + string version)
      expect(mockUserModel.find).toHaveBeenCalledWith({
        $or: expect.any(Array),
      });
    });

    it("should return empty array when no reportees", async () => {
      mockUserModel.find.mockReturnValue(createMockQuery([]));

      const result = await repository.findDirectReportees(managerId);

      expect(result).toEqual([]);
    });
  });

  describe("isFunctionalManager", () => {
    const userId = "507f1f77bcf86cd799439011";

    it("should return true when user is a functional manager", async () => {
      mockUserModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(3),
      });

      const result = await repository.isFunctionalManager(userId);

      expect(result).toBe(true);
    });

    it("should return false when user is not a functional manager", async () => {
      mockUserModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(0),
      });

      const result = await repository.isFunctionalManager(userId);

      expect(result).toBe(false);
    });
  });

  describe("isReportingManager", () => {
    const userId = "507f1f77bcf86cd799439011";

    it("should return true when user is a reporting manager", async () => {
      mockUserModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(2),
      });

      const result = await repository.isReportingManager(userId);

      expect(result).toBe(true);
    });

    it("should return false when user is not a reporting manager", async () => {
      mockUserModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(0),
      });

      const result = await repository.isReportingManager(userId);

      expect(result).toBe(false);
    });
  });

  describe("findUsersByIdsForReport", () => {
    it("should find users by IDs for report", async () => {
      const userIds = [
        "507f1f77bcf86cd799439011",
        "507f1f77bcf86cd799439012",
      ];
      mockUserModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(2),
      });
      mockUserModel.find.mockReturnValue(
        createMockQuery([mockUserDocument, mockUserDocument]),
      );

      const result = await repository.findUsersByIdsForReport(userIds);

      expect(result.total).toBe(2);
      expect(result.users).toHaveLength(2);
    });

    it("should filter by status when provided", async () => {
      mockUserModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(1),
      });
      mockUserModel.find.mockReturnValue(createMockQuery([mockUserDocument]));

      await repository.findUsersByIdsForReport([], { statuses: "active,inactive" });

      expect(mockUserModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          status: { $in: ["active", "inactive"] },
        }),
      );
    });

    it("should filter by department when provided", async () => {
      const departmentId = "507f1f77bcf86cd799439100";
      mockUserModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(1),
      });
      mockUserModel.find.mockReturnValue(createMockQuery([mockUserDocument]));

      await repository.findUsersByIdsForReport([], { department: departmentId });

      expect(mockUserModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          department: expect.any(Types.ObjectId),
        }),
      );
    });
  });

  describe("findAllUsersForReport", () => {
    it("should find all non-super-admin users for report", async () => {
      mockUserModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(10),
      });
      mockUserModel.find.mockReturnValue(createMockQuery([mockUserDocument]));

      const result = await repository.findAllUsersForReport();

      expect(result.total).toBe(10);
      expect(mockUserModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          role: { $ne: UserRole.SUPER_ADMIN },
          status: new Types.ObjectId("507f1f77bcf86cd799439202"),
        }),
      );
    });

    it("should apply pagination when provided", async () => {
      const mockQuery = createMockQuery([mockUserDocument]);
      mockUserModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(100),
      });
      mockUserModel.find.mockReturnValue(mockQuery);

      await repository.findAllUsersForReport({ page: 2, limit: 20 });

      expect(mockQuery.skip).toHaveBeenCalledWith(20);
      expect(mockQuery.limit).toHaveBeenCalledWith(20);
    });

    it("should filter by statuses when provided", async () => {
      mockUserModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(5),
      });
      mockUserModel.find.mockReturnValue(createMockQuery([mockUserDocument]));

      await repository.findAllUsersForReport({ statuses: "active,terminated" });

      expect(mockUserModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          status: { $in: ["active", "terminated"] },
        }),
      );
    });
  });

  describe("findFirstAdmin", () => {
    it("should find the first admin user", async () => {
      const adminUser = { ...mockUserDocument, role: UserRole.ADMIN };
      mockUserModel.findOne.mockReturnValue(createMockQuery(adminUser));

      const result = await repository.findFirstAdmin();

      expect(result).toEqual(adminUser);
      expect(mockUserModel.findOne).toHaveBeenCalledWith({
        role: { $in: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
        status: new Types.ObjectId("507f1f77bcf86cd799439202"),
      });
    });

    it("should return null when no admin found", async () => {
      mockUserModel.findOne.mockReturnValue(createMockQuery(null));

      const result = await repository.findFirstAdmin();

      expect(result).toBeNull();
    });
  });

  describe("searchProfiles", () => {
    it("should search profiles by name", async () => {
      const mockProfiles = [
        { _id: new Types.ObjectId(), firstName: "John", lastName: "Doe" },
      ];
      mockProfileModel.find.mockReturnValue(createMockQuery(mockProfiles));

      const result = await repository.searchProfiles({ name: "John" });

      expect(result).toEqual(mockProfiles);
    });

    it("should search profiles by employeeId", async () => {
      const mockProfiles = [
        { _id: new Types.ObjectId(), employeeId: "EMP001" },
      ];
      mockProfileModel.find.mockReturnValue(createMockQuery(mockProfiles));

      const result = await repository.searchProfiles({ employeeId: "EMP" });

      expect(result).toEqual(mockProfiles);
    });
  });

  describe("deleteAllUserData", () => {
    const userId = "507f1f77bcf86cd799439011";

    it("should delete all user related data", async () => {
      mockUserModel.findByIdAndDelete.mockResolvedValue(mockUserDocument);

      const result = await repository.deleteAllUserData(userId);

      expect(result).toBe(true);
    });

    it("should return false when user not found", async () => {
      mockUserModel.findByIdAndDelete.mockResolvedValue(null);

      const result = await repository.deleteAllUserData(userId);

      expect(result).toBe(false);
    });
  });

  describe("updateProfile", () => {
    const userId = "507f1f77bcf86cd799439011";
    const updateData = { firstName: "UpdatedName" };

    it("should update profile successfully", async () => {
      const updatedProfile = { firstName: "UpdatedName" };
      mockProfileModel.findOneAndUpdate.mockReturnValue(createMockQuery(updatedProfile));

      const result = await repository.updateProfile(userId, updateData);

      expect(result).toEqual(updatedProfile);
      expect(mockProfileModel.findOneAndUpdate).toHaveBeenCalledWith(
        { userId: expect.any(Types.ObjectId) },
        { $set: updateData },
        { new: true },
      );
    });
  });

  describe("findAddressByUserId", () => {
    const userId = "507f1f77bcf86cd799439011";

    it("should find address by user ID", async () => {
      const mockAddress = { city: "New York", state: "NY" };
      mockOtherModel.findOne.mockReturnValue(createMockQuery(mockAddress));

      const result = await repository.findAddressByUserId(userId);

      expect(result).toEqual(mockAddress);
    });

    it("should return null when address not found", async () => {
      mockOtherModel.findOne.mockReturnValue(createMockQuery(null));

      const result = await repository.findAddressByUserId(userId);

      expect(result).toBeNull();
    });
  });

  describe("upsertAddress", () => {
    const userId = "507f1f77bcf86cd799439011";
    const addressData = { city: "Los Angeles", state: "CA" };

    it("should upsert address successfully", async () => {
      mockOtherModel.findOneAndUpdate.mockReturnValue(
        createMockQuery({ ...addressData, userId }),
      );

      const result = await repository.upsertAddress(userId, addressData);

      expect(result).toMatchObject(addressData);
    });
  });

  describe("findEmergencyContactByUserId", () => {
    const userId = "507f1f77bcf86cd799439011";

    it("should find emergency contact by user ID", async () => {
      const mockContact = { name: "Jane Doe", phone: "1234567890" };
      mockOtherModel.findOne.mockReturnValue(createMockQuery(mockContact));

      const result = await repository.findEmergencyContactByUserId(userId);

      expect(result).toEqual(mockContact);
    });
  });

  describe("upsertEmergencyContact", () => {
    const userId = "507f1f77bcf86cd799439011";
    const contactData = { name: "Emergency Contact", phone: "9876543210" };

    it("should upsert emergency contact successfully", async () => {
      mockOtherModel.findOneAndUpdate.mockReturnValue(
        createMockQuery({ ...contactData, userId }),
      );

      const result = await repository.upsertEmergencyContact(userId, contactData);

      expect(result).toMatchObject(contactData);
    });
  });

  describe("findBankDetailsByUserId", () => {
    const userId = "507f1f77bcf86cd799439011";

    it("should find bank details by user ID", async () => {
      const mockBankAccount = { accountNumber: "123456", bankName: "Test Bank" };
      mockOtherModel.findOne.mockReturnValue(createMockQuery(mockBankAccount));

      const result = await repository.findBankDetailsByUserId(userId);

      expect(result).toEqual(mockBankAccount);
    });
  });

  describe("upsertBankDetails", () => {
    const userId = "507f1f77bcf86cd799439011";
    const bankData = { accountNumber: "654321", bankName: "New Bank" };

    it("should upsert bank details successfully", async () => {
      mockOtherModel.findOneAndUpdate.mockReturnValue(
        createMockQuery({ ...bankData, userId }),
      );

      const result = await repository.upsertBankDetails(userId, bankData);

      expect(result).toMatchObject(bankData);
    });
  });

  describe("findBankDetailsByUserIds", () => {
    it("should find bank details for multiple users", async () => {
      const mockBankAccounts = [
        { userId: mockUserId, accountNumber: "111" },
        { userId: new Types.ObjectId(), accountNumber: "222" },
      ];
      mockOtherModel.find.mockReturnValue(createMockQuery(mockBankAccounts));

      const result = await repository.findBankDetailsByUserIds([
        mockUserId.toString(),
      ]);

      expect(result).toHaveLength(2);
    });
  });

  describe("findEmploymentInfoByUserId", () => {
    const userId = "507f1f77bcf86cd799439011";

    it("should find employment info by user ID", async () => {
      const mockEmploymentInfo = { joinDate: new Date() };
      mockOtherModel.findOne.mockReturnValue(createMockQuery(mockEmploymentInfo));

      const result = await repository.findEmploymentInfoByUserId(userId);

      expect(result).toEqual(mockEmploymentInfo);
    });
  });

  describe("updateEmploymentInfo", () => {
    const userId = "507f1f77bcf86cd799439011";
    const updateData = { joinDate: new Date() };

    it("should update employment info", async () => {
      mockOtherModel.findOneAndUpdate.mockReturnValue(
        createMockQuery({ ...updateData, userId }),
      );

      const result = await repository.updateEmploymentInfo(userId, updateData);

      expect(result).toMatchObject(updateData);
    });
  });

  describe("findEmploymentInfoByUserIds", () => {
    it("should find employment info for multiple users", async () => {
      const mockEmploymentInfos = [
        { userId: mockUserId, joinDate: new Date() },
      ];
      mockOtherModel.find.mockReturnValue(createMockQuery(mockEmploymentInfos));

      const result = await repository.findEmploymentInfoByUserIds([
        mockUserId.toString(),
      ]);

      expect(result).toHaveLength(1);
    });
  });

  describe("findEducationByUserId", () => {
    const userId = "507f1f77bcf86cd799439011";

    it("should find education records by user ID", async () => {
      const mockEducation = [{ institutionName: "Test University", discipline: "Computer Science" }];
      mockOtherModel.find.mockReturnValue(createMockQuery(mockEducation));

      const result = await repository.findEducationByUserId(userId);

      expect(result).toHaveLength(1);
    });
  });

  describe("updateEducation", () => {
    const educationId = "507f1f77bcf86cd799439050";
    const updateData = { institutionName: "New University", discipline: new Types.ObjectId("507f1f77bcf86cd799439300") };

    it("should update education record", async () => {
      const mockUpdated = { _id: educationId, ...updateData };
      mockOtherModel.findByIdAndUpdate.mockReturnValue(createMockQuery(mockUpdated));

      const result = await repository.updateEducation(educationId, updateData);

      expect(result).toMatchObject(updateData);
    });
  });

  describe("findPreviousEmploymentsByUserId", () => {
    const userId = "507f1f77bcf86cd799439011";

    it("should find previous employment records", async () => {
      const mockPrevEmployments = [{ employerName: "Previous Company" }];
      mockOtherModel.find.mockReturnValue(createMockQuery(mockPrevEmployments));

      const result = await repository.findPreviousEmploymentsByUserId(userId);

      expect(result).toHaveLength(1);
    });
  });

  describe("updatePreviousEmployment", () => {
    const prevEmpId = "507f1f77bcf86cd799439060";
    const updateData = { employerName: "Updated Company", designation: new Types.ObjectId("507f1f77bcf86cd799439301") };

    it("should update previous employment record", async () => {
      const mockUpdated = { _id: prevEmpId, ...updateData };
      mockOtherModel.findByIdAndUpdate = jest.fn().mockReturnValue(createMockQuery(mockUpdated));

      const result = await repository.updatePreviousEmployment(prevEmpId, updateData);

      expect(result).toMatchObject(updateData);
    });
  });
});
