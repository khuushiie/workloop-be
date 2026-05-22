import {
  Injectable,
  ConflictException,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { User, UserDocument } from "../../users/schemas/user.schema";
import { UserRole } from "../enum/user-role.enum";

export interface ValidationError {
  field: string;
  message: string;
  code: string;
}

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
}

@Injectable()
export class ValidationService {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

  /**
   * Validate if email already exists
   */
  async validateEmailUnique(
    email?: string,
    excludeUserId?: string,
  ): Promise<ValidationResult> {
    if (!email) {
      return { isValid: true, errors: [] };
    }

    const query: any = { email: email.toLowerCase() };
    if (excludeUserId) {
      query._id = { $ne: excludeUserId };
    }

    const existingUser = await this.userModel.findOne(query);

    if (existingUser) {
      return {
        isValid: false,
        errors: [
          {
            field: "email",
            message:
              "A user with this email address already exists. Please use a different email address.",
            code: "EMAIL_EXISTS",
          },
        ],
      };
    }

    return { isValid: true, errors: [] };
  }

  async validateWorkEmailUnique(
    workEmail?: string,
    excludeUserId?: string,
  ): Promise<ValidationResult> {
    if (!workEmail) {
      return { isValid: true, errors: [] };
    }

    const query: any = { workEmail: workEmail.toLowerCase() };
    if (excludeUserId) {
      query._id = { $ne: excludeUserId };
    }

    const existingUser = await this.userModel.findOne(query);

    if (existingUser) {
      return {
        isValid: false,
        errors: [
          {
            field: "workEmail",
            message:
              "A user with this work email already exists. Please use a different work email address.",
            code: "WORK_EMAIL_EXISTS",
          },
        ],
      };
    }

    return { isValid: true, errors: [] };
  }

  /**
   * Validate if employee ID already exists
   */
  async validateEmployeeIdUnique(
    employeeId: string,
    excludeUserId?: string,
  ): Promise<ValidationResult> {
    const query: any = { employeeId };
    if (excludeUserId) {
      query._id = { $ne: excludeUserId };
    }

    const existingUser = await this.userModel.findOne(query);

    if (existingUser) {
      return {
        isValid: false,
        errors: [
          {
            field: "employeeId",
            message:
              "A user with this employee ID already exists. Please use a different employee ID.",
            code: "EMPLOYEE_ID_EXISTS",
          },
        ],
      };
    }

    return { isValid: true, errors: [] };
  }

  /**
   * Validate if username already exists
   */
  async validateUsernameUnique(
    username: string,
    excludeUserId?: string,
  ): Promise<ValidationResult> {
    const query: any = { username: username.toLowerCase() };
    if (excludeUserId) {
      query._id = { $ne: excludeUserId };
    }

    const existingUser = await this.userModel.findOne(query);

    if (existingUser) {
      return {
        isValid: false,
        errors: [
          {
            field: "username",
            message:
              "A user with this username already exists. Please choose a different username.",
            code: "USERNAME_EXISTS",
          },
        ],
      };
    }

    return { isValid: true, errors: [] };
  }

  /**
   * Validate if phone number already exists
   */
  async validatePhoneUnique(
    phone: string,
    excludeUserId?: string,
  ): Promise<ValidationResult> {
    const query: any = { phone };
    if (excludeUserId) {
      query._id = { $ne: excludeUserId };
    }

    const existingUser = await this.userModel.findOne(query);

    if (existingUser) {
      return {
        isValid: false,
        errors: [
          {
            field: "phone",
            message:
              "A user with this phone number already exists. Please use a different phone number.",
            code: "PHONE_EXISTS",
          },
        ],
      };
    }

    return { isValid: true, errors: [] };
  }

  /**
   * Validate if Aadhar card number already exists
   */
  async validateAadharUnique(
    aadharCardNo: string,
    excludeUserId?: string,
  ): Promise<ValidationResult> {
    if (!aadharCardNo) {
      return { isValid: true, errors: [] };
    }

    const query: any = { aadharCardNo };
    if (excludeUserId) {
      query._id = { $ne: excludeUserId };
    }

    const existingUser = await this.userModel.findOne(query);

    if (existingUser) {
      return {
        isValid: false,
        errors: [
          {
            field: "aadharCardNo",
            message:
              "A user with this Aadhar card number already exists. Please use a different Aadhar card number.",
            code: "AADHAR_EXISTS",
          },
        ],
      };
    }

    return { isValid: true, errors: [] };
  }

  /**
   * Validate if PAN card number already exists
   */
  async validatePanUnique(
    panCardNo: string,
    excludeUserId?: string,
  ): Promise<ValidationResult> {
    if (!panCardNo) {
      return { isValid: true, errors: [] };
    }

    const query: any = { panCardNo };
    if (excludeUserId) {
      query._id = { $ne: excludeUserId };
    }

    const existingUser = await this.userModel.findOne(query);

    if (existingUser) {
      return {
        isValid: false,
        errors: [
          {
            field: "panCardNo",
            message:
              "A user with this PAN card number already exists. Please use a different PAN card number.",
            code: "PAN_EXISTS",
          },
        ],
      };
    }

    return { isValid: true, errors: [] };
  }

  /**
   * Validate manager exists and is active
   */
  async validateManager(managerId: string): Promise<ValidationResult> {
    if (!managerId) {
      return { isValid: true, errors: [] };
    }

    const manager = await this.userModel.findOne({
      $or: [{ _id: managerId }, { employeeId: managerId }],
      role: { $nin: [UserRole.SUPER_ADMIN] },
      status: "active",
    });

    if (!manager) {
      return {
        isValid: false,
        errors: [
          {
            field: "manager",
            message:
              "The selected manager is not found or is not an active employee. Please select a valid manager.",
            code: "MANAGER_NOT_FOUND",
          },
        ],
      };
    }

    return { isValid: true, errors: [] };
  }

  /**
   * Validate user exists
   */
  async validateUserExists(userId: string): Promise<ValidationResult> {
    const user = await this.userModel.findById(userId);

    if (!user) {
      return {
        isValid: false,
        errors: [
          {
            field: "userId",
            message: "User not found. Please check the user ID and try again.",
            code: "USER_NOT_FOUND",
          },
        ],
      };
    }

    return { isValid: true, errors: [] };
  }

  /**
   * Comprehensive employee validation
   */
  async validateEmployeeData(
    employeeData: any,
    excludeUserId?: string,
  ): Promise<ValidationResult> {
    const errors: ValidationError[] = [];

    // Validate email
    const emailValidation = await this.validateEmailUnique(
      employeeData.email,
      excludeUserId,
    );
    if (!emailValidation.isValid) {
      errors.push(...emailValidation.errors);
    }

    // Validate work email if provided
    const workEmailValidation = await this.validateWorkEmailUnique(
      employeeData.workEmail,
      excludeUserId,
    );
    if (!workEmailValidation.isValid) {
      errors.push(...workEmailValidation.errors);
    }

    // Validate employee ID
    const employeeIdValidation = await this.validateEmployeeIdUnique(
      employeeData.employeeId,
      excludeUserId,
    );
    if (!employeeIdValidation.isValid) {
      errors.push(...employeeIdValidation.errors);
    }

    // Validate username if provided
    if (employeeData.username) {
      const usernameValidation = await this.validateUsernameUnique(
        employeeData.username,
        excludeUserId,
      );
      if (!usernameValidation.isValid) {
        errors.push(...usernameValidation.errors);
      }
    }

    // Validate phone
    const phoneValidation = await this.validatePhoneUnique(
      employeeData.phone,
      excludeUserId,
    );
    if (!phoneValidation.isValid) {
      errors.push(...phoneValidation.errors);
    }

    // Validate Aadhar if provided
    if (employeeData.aadharCardNo) {
      const aadharValidation = await this.validateAadharUnique(
        employeeData.aadharCardNo,
        excludeUserId,
      );
      if (!aadharValidation.isValid) {
        errors.push(...aadharValidation.errors);
      }
    }

    // Validate PAN if provided
    if (employeeData.panCardNo) {
      const panValidation = await this.validatePanUnique(
        employeeData.panCardNo,
        excludeUserId,
      );
      if (!panValidation.isValid) {
        errors.push(...panValidation.errors);
      }
    }

    // Validate manager if provided
    if (employeeData.manager) {
      const managerValidation = await this.validateManager(
        employeeData.manager,
      );
      if (!managerValidation.isValid) {
        errors.push(...managerValidation.errors);
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }

  /**
   * Throw user-friendly exceptions based on validation errors
   */
  throwValidationException(errors: ValidationError[]): never {
    if (errors.length === 1) {
      const error = errors[0];
      throw new ConflictException(error.message);
    } else if (errors.length > 1) {
      const errorMessages = errors.map((error) => error.message).join(" ");
      throw new ConflictException(errorMessages);
    }
    throw new BadRequestException("Validation failed");
  }

  /**
   * Validate leave request conflicts
   */
  async validateLeaveConflicts(
    userId: string,
    startDate: string,
    endDate: string,
    isHalfDay: boolean,
    excludeLeaveId?: string,
  ): Promise<ValidationResult> {
    // This would be implemented in the leave service
    // For now, return a placeholder
    return { isValid: true, errors: [] };
  }

  /**
   * Validate attendance conflicts
   */
  async validateAttendanceConflicts(
    userId: string,
    date: string,
    checkInTime: string,
    checkOutTime: string,
  ): Promise<ValidationResult> {
    // This would be implemented in the attendance service
    // For now, return a placeholder
    return { isValid: true, errors: [] };
  }
}
