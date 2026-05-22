import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Standard API Response Wrapper
 * All V2 APIs should use this format for consistency
 */
export class ApiResponseDto<T> {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiPropertyOptional()
  data?: T;

  @ApiPropertyOptional({ example: 'Operation completed successfully' })
  message?: string;

  @ApiPropertyOptional()
  error?: string;

  static success<T>(data: T, message?: string): ApiResponseDto<T> {
    const response = new ApiResponseDto<T>();
    response.success = true;
    response.data = data;
    response.message = message;
    return response;
  }

  static error<T>(error: string, message?: string): ApiResponseDto<T> {
    const response = new ApiResponseDto<T>();
    response.success = false;
    response.error = error;
    response.message = message;
    return response;
  }
}

/**
 * Paginated Response Wrapper
 */
export class PaginatedResponseDto<T> {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty()
  data!: {
    items: T[];
    pagination: PaginationMeta;
  };

  @ApiPropertyOptional({ example: 'Data retrieved successfully' })
  message?: string;
}

export class PaginationMeta {
  @ApiProperty({ example: 100 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;

  @ApiProperty({ example: 10 })
  totalPages!: number;

  @ApiProperty({ example: true })
  hasNextPage!: boolean;

  @ApiProperty({ example: false })
  hasPreviousPage!: boolean;
}

export function createPaginatedResponse<T>(
  items: T[],
  total: number,
  page: number,
  limit: number,
  message?: string,
): PaginatedResponseDto<T> {
  const totalPages = Math.ceil(total / limit);
  return {
    success: true,
    data: {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    },
    message,
  };
}
