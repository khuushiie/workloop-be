import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import { Response } from "express";
import { ResponseService } from "../services/response.service";

function isMongooseValidationError(e: unknown): e is Error & { errors: Record<string, { message?: string }> } {
  return (
    e instanceof Error &&
    (e as any).name === "ValidationError" &&
    typeof (e as any).errors === "object"
  );
}

function formatMongooseValidationMessage(e: Error & { errors: Record<string, { message?: string }> }): string {
  const errors = (e as any).errors as Record<string, { message?: string }>;
  const messages = Object.entries(errors)
    .map(([path, err]) => {
      const msg = err?.message || `${path} is invalid`;
      const friendly = path.replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase()).trim();
      return msg.includes("required") ? `${friendly} is required.` : `${friendly}: ${msg}`;
    })
    .filter(Boolean);
  if (messages.length === 0) return "Validation failed. Please check the data you entered.";
  if (messages.length === 1) return messages[0];
  return "Validation failed: " + messages.join(" ");
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  constructor(private readonly responseService: ResponseService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = "Internal server error";
    let error: string | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === "string") {
        message = exceptionResponse;
      } else if (
        typeof exceptionResponse === "object" &&
        exceptionResponse !== null
      ) {
        const responseObj = exceptionResponse as any;
        message = responseObj.message || responseObj.error || message;
        error = responseObj.error;
      }
    } else if (isMongooseValidationError(exception)) {
      status = HttpStatus.BAD_REQUEST;
      message = formatMongooseValidationMessage(exception);
      error = "Validation Error";
    } else if (exception instanceof Error) {
      message = exception.message;
    }

    // Log the error for debugging
    console.error("API Exception:", {
      message: exception instanceof Error ? exception.message : "Unknown error",
      stack: exception instanceof Error ? exception.stack : undefined,
      url: request.url,
      method: request.method,
      timestamp: new Date().toISOString(),
    });

    const errorResponse = this.responseService.error(message, status, error);
    response.status(status).json(errorResponse);
  }
}
