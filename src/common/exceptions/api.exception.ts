import { HttpException, HttpStatus } from "@nestjs/common";

export class ApiException extends HttpException {
  constructor(
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    error?: string,
  ) {
    super(
      {
        success: false,
        message,
        error: error || message,
        statusCode: status,
        timestamp: new Date().toISOString(),
      },
      status,
    );
  }
}

export class ValidationException extends ApiException {
  constructor(message: string = "Validation failed", errors?: any) {
    super(message, HttpStatus.UNPROCESSABLE_ENTITY, errors);
  }
}

export class NotFoundException extends ApiException {
  constructor(message: string = "Resource not found") {
    super(message, HttpStatus.NOT_FOUND);
  }
}

export class ForbiddenException extends ApiException {
  constructor(message: string = "Access forbidden") {
    super(message, HttpStatus.FORBIDDEN);
  }
}

export class UnauthorizedException extends ApiException {
  constructor(message: string = "Unauthorized access") {
    super(message, HttpStatus.UNAUTHORIZED);
  }
}

export class ConflictException extends ApiException {
  constructor(message: string = "Resource conflict") {
    super(message, HttpStatus.CONFLICT);
  }
}

export class BadRequestException extends ApiException {
  constructor(message: string = "Bad request") {
    super(message, HttpStatus.BAD_REQUEST);
  }
}
