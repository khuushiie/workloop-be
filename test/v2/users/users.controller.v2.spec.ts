/// <reference types="jest" />
import { Test, TestingModule } from "@nestjs/testing";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { Types } from "mongoose";
import { UsersControllerV2 } from "../../../src/v2/users/users.controller.v2";
import { UsersServiceV2 } from "../../../src/v2/users/users.service.v2";
import { UserRole, UserStatus } from "../../../src/v2/users/schemas";
import { CreateUserDtoV2, UserQueryDtoV2 } from "../../../src/v2/users/dto";
import { CreateUserResult } from "../../../src/v2/users/users.repository.v2";
import { ApiResponseDto, SortOrder } from "../../../src/v2/common/dto";
import { PaginatedData } from "../../../src/v2/users/users.service.v2";
import { JwtAuthGuard } from "../../../src/common/guards/jwt-auth.guard";
import { PermissionGuard } from "../../../src/rbac/guards/permission.guard";
import { IAuthenticatedRequest } from "../../../src/v2/common/interfaces/authenticated-request.interface";

describe("UsersControllerV2", () => {
  let controller: UsersControllerV2;
  let service: jest.Mocked<UsersServiceV2>;

  const mockUserId = new Types.ObjectId("507f1f77bcf86cd799439011");

  const mockRequest: IAuthenticatedRequest = {
    user: {
      sub: mockUserId.toString(),
      workEmail: "test@company.com",
      role: UserRole.ADMIN,
      organizationId: new Types.ObjectId("507f1f77bcf86cd799439099").toString(),
    },
  } as IAuthenticatedRequest;

  // Mock complete user result
  const mockCreateUserResult: CreateUserResult = {
    user: {
      _id: mockUserId,
      email: "john.doe@company.com",
      workEmail: "john.doe@work.com",
      role: UserRole.EMPLOYEE,
      isSuperAdmin: false,
      status: UserStatus.ACTIVE,
    } as any,
    profile: {
      _id: new Types.ObjectId(),
      userId: mockUserId,
      employeeId: "EMP001",
      firstName: "John",
      lastName: "Doe",
    } as any,
  };

  const mockUserListItem = {
    id: "507f1f77bcf86cd799439011",
    fullName: "John Doe",
    employeeId: "EMP001",
    email: "john.doe@company.com",
    workEmail: "john.doe@work.com",
    departmentName: "Engineering",
    designationName: "Software Engineer",
    department: "507f1f77bcf86cd799439020",
    designation: "507f1f77bcf86cd799439021",
    joiningDate: "2024-01-15",
    aadhaarNumber: "123456789012",
    panNumber: "ABCDE1234F",
    bankDetails: {
      accountHolderName: "John Doe",
      accountNumber: "1234567890",
      ifscCode: "HDFC0001234",
      bankName: "HDFC Bank",
    },
    reportingManagerName: "Jane Smith",
    functionalManagerName: "Bob Johnson",
    status: UserStatus.ACTIVE,
  };

  // Mock response data for single user operations (UserDetailDtoV2 format)
  const mockUserDetailResponse: any = {
    id: "507f1f77bcf86cd799439011",
    email: "john.doe@company.com",
    workEmail: "john.doe@work.com",
    role: UserRole.EMPLOYEE,
    status: UserStatus.ACTIVE,
    isSuperAdmin: false,
    employeeId: "EMP001",
    firstName: "John",
    lastName: "Doe",
    phone: "9876543210",
    gender: "507f1f77bcf86cd799439203",
    genderName: "Male",
    bloodGroup: "O+",
    uanNumber: "100123456789",
    aadharCardNo: "123456789012",
    panCardNo: "ABCDE1234F",
    dob: "1990-01-01",
    profilePic: "https://example.com/profile.jpg",
    department: "507f1f77bcf86cd799439020",
    designation: "507f1f77bcf86cd799439021",
    joinDate: "2024-01-15",
    employmentType: "507f1f77bcf86cd799439022",
    workLocation: "Mumbai Office",
    workMode: "507f1f77bcf86cd799439023",
    address: {
      street: "123 Main Street",
      city: "Mumbai",
      state: "Maharashtra",
      zipCode: "400001",
      country: "India",
    },
    emergencyContact: {
      name: "Jane Doe",
      relationshipId: "507f1f77bcf86cd799439204",
      phone: "9876543217",
    },
    bankDetails: {
      accountHolderName: "John Doe",
      accountNumber: "1234567890",
      ifscCode: "HDFC0001234",
      bankName: "HDFC Bank",
      branchName: "Mumbai Branch",
    },
    educationDetails: [
      {
        institutionName: "MIT",
        discipline: new Types.ObjectId("507f1f77bcf86cd799439205"),
        startDate: "2016-07-01",
        endDate: "2020-06-30",
        grade: "A",
        percentage: 85.5,
      },
    ],
    previousEmployments: [
      {
        employerName: "Google",
        designation: new Types.ObjectId("507f1f77bcf86cd799439205"),
        startDate: "2020-07-01",
        endDate: "2023-12-31",
        annualCTC: 2500000,
        breakReason: "Better opportunity",
      },
    ],
  };

  const mockCreateApiResponse = ApiResponseDto.success(
    mockCreateUserResult,
    "User created successfully with all related data",
  );

  const mockPaginatedResponse: PaginatedData<typeof mockUserListItem> = {
    data: [mockUserListItem],
    pagination: {
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  };

  const mockFilterResponse = [
    { id: "507f1f77bcf86cd799439011", fullName: "John Doe" },
    { id: "507f1f77bcf86cd799439012", fullName: "Jane Smith" },
  ];

  // Mock service
  const mockUsersService = {
    createUser: jest.fn(),
    findAllUsers: jest.fn(),
    findUserById: jest.fn(),
    updateUser: jest.fn(),
    deleteUser: jest.fn(),
    getUsersForFilter: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersControllerV2],
      providers: [
        {
          provide: UsersServiceV2,
          useValue: mockUsersService,
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: jest.fn().mockReturnValue(true) })
      .overrideGuard(PermissionGuard)
      .useValue({ canActivate: jest.fn().mockReturnValue(true) })
      .compile();

    controller = module.get<UsersControllerV2>(UsersControllerV2);
    service = module.get(UsersServiceV2);

    // Reset all mocks
    jest.clearAllMocks();
  });

  describe("createUser", () => {
    const createUserDto: CreateUserDtoV2 = {
      email: "john.doe@company.com",
      workEmail: "john.doe@work.com",
      role: UserRole.EMPLOYEE,
      employeeId: "EMP001",
      firstName: "John",
      lastName: "Doe",
      joinDate: "2024-01-15",
      gender: "507f1f77bcf86cd799439203",
      department: "507f1f77bcf86cd799439200",
      designation: "507f1f77bcf86cd799439201",
    };

    it("should create a user successfully", async () => {
      service.createUser.mockResolvedValue(mockCreateApiResponse);

      const result = await controller.createUser(createUserDto, mockRequest);

      expect(result).toEqual(mockCreateApiResponse);
      expect(result.success).toBe(true);
      expect(result.data?.user.email).toBe(createUserDto.email);
      expect(service.createUser).toHaveBeenCalledWith(createUserDto, mockRequest.user);
      expect(service.createUser).toHaveBeenCalledTimes(1);
    });

    it("should propagate ConflictException when email exists", async () => {
      service.createUser.mockRejectedValue(
        new ConflictException("Email already exists"),
      );

      await expect(controller.createUser(createUserDto, mockRequest)).rejects.toThrow(
        ConflictException,
      );
      await expect(controller.createUser(createUserDto, mockRequest)).rejects.toThrow(
        "Email already exists",
      );
    });

    it("should create user with all related data", async () => {
      const dtoWithAllFields: CreateUserDtoV2 = {
        ...createUserDto,
        isSuperAdmin: false,
        roleId: "507f1f77bcf86cd799439012",
        reportingManager: "507f1f77bcf86cd799439013",
        functionalManager: "507f1f77bcf86cd799439014",
        phone: "+91-9876543210",
        gender: "male",
        bloodGroup: "O+",
        dob: "1990-01-15",
        address: {
          street: "123 Main St",
          city: "Mumbai",
          state: "Maharashtra",
          country: "India",
        },
        emergencyContact: {
          name: "Jane Doe",
          relationshipId: "507f1f77bcf86cd799439204",
          phone: "+91-9876543211",
        },
        bankDetails: {
          accountHolderName: "John Doe",
          accountNumber: "1234567890",
          ifscCode: "HDFC0001234",
          bankName: "HDFC Bank",
        },
      };

      service.createUser.mockResolvedValue(mockCreateApiResponse);

      await controller.createUser(dtoWithAllFields, mockRequest);

      expect(service.createUser).toHaveBeenCalledWith(dtoWithAllFields, mockRequest.user);
    });
  });

  describe("findAllUsers", () => {
    it("should return paginated users", async () => {
      service.findAllUsers.mockResolvedValue(mockPaginatedResponse);

      const query: UserQueryDtoV2 = {};
      const result = await controller.findAllUsers(mockRequest, query);

      expect(result).toEqual(mockPaginatedResponse);
      expect(result.data).toHaveLength(1);
      expect(service.findAllUsers).toHaveBeenCalledWith(query, mockRequest.user);
    });

    it("should pass filter parameters to service", async () => {
      service.findAllUsers.mockResolvedValue(mockPaginatedResponse);

      const query: UserQueryDtoV2 = {
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
        email: "test@company.com",
      };

      await controller.findAllUsers(mockRequest, query);

      expect(service.findAllUsers).toHaveBeenCalledWith(query, mockRequest.user);
    });

    it("should pass pagination parameters to service", async () => {
      service.findAllUsers.mockResolvedValue(mockPaginatedResponse);

      const query: UserQueryDtoV2 = {
        page: 2,
        limit: 20,
        sortBy: "email",
        sortOrder: SortOrder.ASC,
      };

      await controller.findAllUsers(mockRequest, query);

      expect(service.findAllUsers).toHaveBeenCalledWith(query, mockRequest.user);
    });

    it("should return empty list when no users found", async () => {
      const emptyResponse: PaginatedData<typeof mockUserListItem> = {
        data: [],
        pagination: {
          total: 0,
          page: 1,
          limit: 10,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      };

      service.findAllUsers.mockResolvedValue(emptyResponse);

      const result = await controller.findAllUsers(mockRequest, {});

      expect(result.data).toHaveLength(0);
      expect(result.pagination.total).toBe(0);
    });
  });

  describe("findUserById", () => {
    const userId = "507f1f77bcf86cd799439011";

    it("should return comprehensive user details by ID", async () => {
      const response = ApiResponseDto.success(
        mockUserDetailResponse,
        "User retrieved successfully",
      );
      service.findUserById.mockResolvedValue(response);

      const result = await controller.findUserById(userId);

      expect(result).toEqual(response);
      expect(result.data?.id).toBe(userId);
      expect(result.data?.email).toBe("john.doe@company.com");
      expect(result.data?.firstName).toBe("John");
      expect(result.data?.lastName).toBe("Doe");
      expect(service.findUserById).toHaveBeenCalledWith(userId);
    });

    it("should include all related data in response", async () => {
      const response = ApiResponseDto.success(
        mockUserDetailResponse,
        "User retrieved successfully",
      );
      service.findUserById.mockResolvedValue(response);

      const result = await controller.findUserById(userId);

      expect(result.data?.address).toBeDefined();
      expect(result.data?.emergencyContact).toBeDefined();
      expect(result.data?.bankDetails).toBeDefined();
      expect(result.data?.educationDetails).toBeDefined();
      expect(result.data?.previousEmployments).toBeDefined();
    });

    it("should propagate NotFoundException when user not found", async () => {
      service.findUserById.mockRejectedValue(
        new NotFoundException(`User with ID ${userId} not found`),
      );

      await expect(controller.findUserById(userId)).rejects.toThrow(
        NotFoundException,
      );
      await expect(controller.findUserById(userId)).rejects.toThrow(
        `User with ID ${userId} not found`,
      );
    });
  });

  describe("updateUser", () => {
    const userId = "507f1f77bcf86cd799439011";
    const updateUserDto = {
      firstName: "Updated",
      lastName: "Name",
    };

    it("should update user successfully", async () => {
      const response = ApiResponseDto.success(
        mockUserDetailResponse,
        "User updated successfully",
      );
      service.updateUser.mockResolvedValue(response);

      const result = await controller.updateUser(userId, updateUserDto, mockRequest);

      expect(result).toEqual(response);
      expect(service.updateUser).toHaveBeenCalledWith(userId, updateUserDto, mockRequest.user);
    });

    it("should propagate NotFoundException when user not found", async () => {
      service.updateUser.mockRejectedValue(
        new NotFoundException(`User with ID ${userId} not found`),
      );

      await expect(
        controller.updateUser(userId, updateUserDto, mockRequest),
      ).rejects.toThrow(NotFoundException);
    });

    it("should propagate ConflictException when email already exists", async () => {
      service.updateUser.mockRejectedValue(
        new ConflictException("Email already exists"),
      );

      await expect(
        controller.updateUser(userId, { email: "existing@email.com" }, mockRequest),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe("deleteUser", () => {
    const userId = "507f1f77bcf86cd799439011";

    it("should delete user successfully", async () => {
      const response = ApiResponseDto.success(
        { deleted: true },
        "User deleted successfully",
      );
      service.deleteUser.mockResolvedValue(response);

      const result = await controller.deleteUser(userId);

      expect(result).toEqual(response);
      expect(result.data?.deleted).toBe(true);
      expect(service.deleteUser).toHaveBeenCalledWith(userId);
    });

    it("should propagate NotFoundException when user not found", async () => {
      service.deleteUser.mockRejectedValue(
        new NotFoundException(`User with ID ${userId} not found`),
      );

      await expect(controller.deleteUser(userId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe("getUsersForFilter", () => {
    it("should return all active users with id and fullName", async () => {
      service.getUsersForFilter.mockResolvedValue(mockFilterResponse);

      const result = await controller.getUsersForFilter(mockRequest, undefined);

      expect(result).toEqual(mockFilterResponse);
      expect(result).toHaveLength(2);
      expect(result[0]).toHaveProperty("id");
      expect(result[0]).toHaveProperty("fullName");
      expect(service.getUsersForFilter).toHaveBeenCalledWith(false, false, mockRequest.user);
    });

    it("should return empty array when no users found", async () => {
      service.getUsersForFilter.mockResolvedValue([]);

      const result = await controller.getUsersForFilter(mockRequest, undefined);

      expect(result).toEqual([]);
      expect(result).toHaveLength(0);
    });

    it("should pass includeInactive=false by default", async () => {
      service.getUsersForFilter.mockResolvedValue(mockFilterResponse);

      await controller.getUsersForFilter(mockRequest, undefined);

      expect(service.getUsersForFilter).toHaveBeenCalledWith(false, false, mockRequest.user);
    });

    it('should pass includeInactive=true when query param is "true"', async () => {
      service.getUsersForFilter.mockResolvedValue(mockFilterResponse);

      await controller.getUsersForFilter(mockRequest, "true");

      expect(service.getUsersForFilter).toHaveBeenCalledWith(true, false, mockRequest.user);
    });

    it('should pass includeInactive=false when query param is "false"', async () => {
      service.getUsersForFilter.mockResolvedValue(mockFilterResponse);

      await controller.getUsersForFilter(mockRequest, "false");

      expect(service.getUsersForFilter).toHaveBeenCalledWith(false, false, mockRequest.user);
    });

    it("should return users with correct structure", async () => {
      service.getUsersForFilter.mockResolvedValue(mockFilterResponse);

      const result = await controller.getUsersForFilter(mockRequest, undefined);

      expect(result[0].id).toBe("507f1f77bcf86cd799439011");
      expect(result[0].fullName).toBe("John Doe");
      expect(result[1].id).toBe("507f1f77bcf86cd799439012");
      expect(result[1].fullName).toBe("Jane Smith");
    });
  });
});
