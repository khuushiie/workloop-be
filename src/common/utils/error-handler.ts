import { HttpException, HttpStatus } from "@nestjs/common";

export interface UserFriendlyError {
  message: string;
  field?: string;
  code?: string;
  statusCode: number;
}

export class ErrorHandler {
  /**
   * Create user-friendly error messages for common validation scenarios
   */
  static createUserFriendlyError(
    message: string,
    field?: string,
    code?: string,
    statusCode: number = HttpStatus.CONFLICT,
  ): UserFriendlyError {
    return {
      message,
      field,
      code,
      statusCode,
    };
  }

  /**
   * Handle duplicate field errors with user-friendly messages
   */
  static handleDuplicateError(field: string, value: string): UserFriendlyError {
    const fieldMessages: Record<string, string> = {
      email: `A user with the email address "${value}" already exists. Please use a different email address.`,
      employeeId: `A user with the employee ID "${value}" already exists. Please use a different employee ID.`,
      username: `A user with the username "${value}" already exists. Please choose a different username.`,
      phone: `A user with the phone number "${value}" already exists. Please use a different phone number.`,
      aadharCardNo: `A user with the Aadhar card number "${value}" already exists. Please use a different Aadhar card number.`,
      panCardNo: `A user with the PAN card number "${value}" already exists. Please use a different PAN card number.`,
    };

    return this.createUserFriendlyError(
      fieldMessages[field] || `A user with this ${field} already exists.`,
      field,
      `${field.toUpperCase()}_EXISTS`,
    );
  }

  /**
   * Handle not found errors with user-friendly messages
   */
  static handleNotFoundError(
    resource: string,
    identifier?: string,
  ): UserFriendlyError {
    const message = identifier
      ? `${resource} with ID "${identifier}" not found. Please check the ${resource.toLowerCase()} ID and try again.`
      : `${resource} not found. Please check your request and try again.`;

    return this.createUserFriendlyError(
      message,
      "id",
      `${resource.toUpperCase()}_NOT_FOUND`,
      HttpStatus.NOT_FOUND,
    );
  }

  /**
   * Handle validation errors with user-friendly messages
   */
  static handleValidationError(
    field: string,
    reason: string,
  ): UserFriendlyError {
    return this.createUserFriendlyError(
      `Invalid ${field}: ${reason}`,
      field,
      "VALIDATION_ERROR",
      HttpStatus.BAD_REQUEST,
    );
  }

  /**
   * Handle business logic errors with user-friendly messages
   */
  static handleBusinessLogicError(
    message: string,
    field?: string,
  ): UserFriendlyError {
    return this.createUserFriendlyError(
      message,
      field,
      "BUSINESS_LOGIC_ERROR",
      HttpStatus.CONFLICT,
    );
  }

  /**
   * Convert error to user-friendly format for frontend
   */
  static formatErrorForFrontend(error: any): UserFriendlyError {
    // Handle NestJS HttpException
    if (error instanceof HttpException) {
      const response = error.getResponse();
      if (typeof response === "string") {
        return {
          message: response,
          statusCode: error.getStatus(),
        };
      } else if (typeof response === "object" && response["message"]) {
        return {
          message: Array.isArray(response["message"])
            ? response["message"].join(" ")
            : response["message"],
          statusCode: error.getStatus(),
        };
      }
    }

    // Handle MongoDB duplicate key error
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern)[0];
      const value = error.keyValue[field];
      return this.handleDuplicateError(field, value);
    }

    // Handle generic errors
    return {
      message:
        error.message || "An unexpected error occurred. Please try again.",
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    };
  }
}

/**
 * Custom exception class for user-friendly errors
 */
export class UserFriendlyException extends HttpException {
  constructor(error: UserFriendlyError) {
    super(
      {
        message: error.message,
        field: error.field,
        code: error.code,
        timestamp: new Date().toISOString(),
      },
      error.statusCode,
    );
  }
}
