import { Module, Global } from "@nestjs/common";
import { ResponseService } from "./services/response.service";
import { APP_FILTER, APP_INTERCEPTOR } from "@nestjs/core";
import { ResponseInterceptor } from "./interceptors/response.interceptor";
import { ApiExceptionFilter } from "./filters/api-exception.filter";

@Global()
@Module({
  providers: [
    ResponseService,
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: ApiExceptionFilter,
    },
  ],
  exports: [ResponseService],
})
export class CommonModule {}
