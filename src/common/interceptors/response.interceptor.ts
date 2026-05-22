import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  HttpStatus,
} from "@nestjs/common";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";
import { ResponseService } from "../services/response.service";

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(private readonly responseService: ResponseService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const httpContext = context.switchToHttp();
    const response = httpContext.getResponse();
    const request = httpContext.getRequest();

    return next.handle().pipe(
      map((data) => {
        // If the response is already formatted (e.g. ApiResponseDto with success + data), return as is and add timestamp if missing
        if (
          data &&
          typeof data === "object" &&
          "success" in data &&
          ("data" in data || "timestamp" in data)
        ) {
          if (!("timestamp" in data) || (data as any).timestamp == null) {
            (data as any).timestamp = new Date().toISOString();
          }
          if (!("statusCode" in data) || (data as any).statusCode == null) {
            (data as any).statusCode = response.statusCode || 200;
          }
          return data;
        }

        // Auto-format responses that aren't already formatted
        const statusCode = response.statusCode || HttpStatus.OK;

        if (
          data &&
          typeof data === "object" &&
          "message" in data &&
          Object.keys(data).length === 1 &&
          typeof data.message === "string"
        ) {
          return {
            success: true,
            message: data.message,
            statusCode,
            timestamp: new Date().toISOString(),
          };
        }

        // Handle different HTTP methods
        switch (request.method) {
          case "POST":
            return this.responseService.created(
              data,
              "Resource created successfully",
            );
          case "PUT":
          case "PATCH":
            return this.responseService.success(
              data,
              "Resource updated successfully",
            );
          case "DELETE":
            return this.responseService.success(
              data,
              "Resource deleted successfully",
            );
          default:
            return this.responseService.success(data, "Success");
        }
      }),
    );
  }
}
