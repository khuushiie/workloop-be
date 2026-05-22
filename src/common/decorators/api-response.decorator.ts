import { applyDecorators, Type } from "@nestjs/common";
import {
  ApiResponse,
  PaginatedResponse,
} from "../interfaces/api-response.interface";

/**
 * Custom decorator for consistent API responses
 * Note: This is a simplified version without Swagger integration
 * To enable full Swagger documentation, install @nestjs/swagger
 */
export function ApiResponseDecorator<T>(
  model: Type<T>,
  options: {
    status?: number;
    description?: string;
    isArray?: boolean;
    isPaginated?: boolean;
  } = {},
) {
  const {
    status = 200,
    description = "Success",
    isArray = false,
    isPaginated = false,
  } = options;

  // For now, just return an empty decorator
  // In a full implementation with Swagger, this would generate API documentation
  return applyDecorators();
}

/**
 * Decorator for error responses
 * Note: This is a simplified version without Swagger integration
 */
export function ApiErrorResponseDecorator(status: number, description: string) {
  // For now, just return an empty decorator
  // In a full implementation with Swagger, this would generate API documentation
  return applyDecorators();
}
