import { Injectable } from "@nestjs/common";
import {
  ApiResponse,
  PaginatedResponse,
} from "../interfaces/api-response.interface";

@Injectable()
export class ResponseService {
  /**
   * Create a successful response
   */
  success<T>(
    data: T,
    message: string = "Success",
    statusCode: number = 200,
  ): ApiResponse<T> {
    return {
      success: true,
      message,
      data,
      statusCode,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Create an error response
   */
  error(
    message: string,
    statusCode: number = 400,
    error?: string,
  ): ApiResponse {
    return {
      success: false,
      message,
      error: error || message,
      statusCode,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Create a paginated response
   */
  paginated<T>(
    data: T[],
    page: number,
    limit: number,
    total: number,
    message: string = "Success",
    statusCode: number = 200,
  ): PaginatedResponse<T> {
    const totalPages = Math.ceil(total / limit);

    return {
      success: true,
      message,
      data,
      statusCode,
      timestamp: new Date().toISOString(),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
    };
  }

  /**
   * Create a created response (201)
   */
  created<T>(
    data: T,
    message: string = "Resource created successfully",
  ): ApiResponse<T> {
    return this.success(data, message, 201);
  }

  /**
   * Create a no content response (204)
   */
  noContent(message: string = "No content"): ApiResponse {
    return {
      success: true,
      message,
      statusCode: 204,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Create a not found response (404)
   */
  notFound(message: string = "Resource not found"): ApiResponse {
    return this.error(message, 404);
  }

  /**
   * Create a forbidden response (403)
   */
  forbidden(message: string = "Access forbidden"): ApiResponse {
    return this.error(message, 403);
  }

  /**
   * Create an unauthorized response (401)
   */
  unauthorized(message: string = "Unauthorized access"): ApiResponse {
    return this.error(message, 401);
  }

  /**
   * Create a bad request response (400)
   */
  badRequest(message: string = "Bad request", error?: string): ApiResponse {
    return this.error(message, 400, error);
  }

  /**
   * Create an internal server error response (500)
   */
  internalError(message: string = "Internal server error"): ApiResponse {
    return this.error(message, 500);
  }

  /**
   * Create a validation error response (422)
   */
  validationError(
    message: string = "Validation failed",
    error?: string,
  ): ApiResponse {
    return this.error(message, 422, error);
  }
}
