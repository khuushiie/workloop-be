# Common Module - Standardized API Responses

This module provides a centralized way to format all API responses consistently across the application.

## Features

- **Consistent Response Format**: All API responses follow the same structure
- **Automatic Response Interceptor**: Automatically formats responses based on HTTP methods
- **Custom Exception Handling**: Standardized error responses
- **Type Safety**: Full TypeScript support with interfaces
- **Swagger Integration**: Automatic API documentation generation

## Response Format

All API responses follow this structure:

```typescript
{
  success: boolean;
  message: string;
  data?: any;
  error?: string;
  statusCode: number;
  timestamp: string;
}
```

### Success Response Example
```json
{
  "success": true,
  "message": "Timesheet created successfully",
  "data": {
    "_id": "68d0ea41c40299130f278954",
    "userId": "68cd0a789836efda05149dfa",
    "project": "My Project",
    "tasks": [...],
    "totalHours": 8,
    "status": "draft"
  },
  "statusCode": 201,
  "timestamp": "2025-01-22T10:30:00.000Z"
}
```

### Error Response Example
```json
{
  "success": false,
  "message": "You can only edit your own timesheets",
  "error": "You can only edit your own timesheets",
  "statusCode": 403,
  "timestamp": "2025-01-22T10:30:00.000Z"
}
```

## Usage

### In Controllers

```typescript
import { ResponseService } from '../common/services/response.service';

@Controller('example')
export class ExampleController {
  constructor(private readonly responseService: ResponseService) {}

  @Post()
  async create(@Body() data: any) {
    const result = await this.service.create(data);
    return this.responseService.created(result, 'Resource created successfully');
  }

  @Get()
  async findAll() {
    const data = await this.service.findAll();
    return this.responseService.success(data, 'Data retrieved successfully');
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    const data = await this.service.findOne(id);
    return this.responseService.success(data, 'Data retrieved successfully');
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() data: any) {
    const result = await this.service.update(id, data);
    return this.responseService.success(result, 'Resource updated successfully');
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    await this.service.remove(id);
    return this.responseService.success(null, 'Resource deleted successfully');
  }
}
```

### In Services

```typescript
import { ResponseService } from '../common/services/response.service';
import { NotFoundException, BadRequestException } from '../common/exceptions/api.exception';

@Injectable()
export class ExampleService {
  constructor(private readonly responseService: ResponseService) {}

  async findOne(id: string) {
    const data = await this.model.findById(id);
    if (!data) {
      throw new NotFoundException('Resource not found');
    }
    return data;
  }

  async create(data: any) {
    if (!data.name) {
      throw new BadRequestException('Name is required');
    }
    return await this.model.create(data);
  }
}
```

## Available Response Methods

### ResponseService Methods

- `success(data, message?, statusCode?)` - Success response (200)
- `created(data, message?)` - Created response (201)
- `noContent(message?)` - No content response (204)
- `error(message, statusCode?, error?)` - Error response
- `notFound(message?)` - Not found response (404)
- `forbidden(message?)` - Forbidden response (403)
- `unauthorized(message?)` - Unauthorized response (401)
- `badRequest(message?, error?)` - Bad request response (400)
- `internalError(message?)` - Internal server error (500)
- `validationError(message?, error?)` - Validation error (422)
- `paginated(data, page, limit, total, message?, statusCode?)` - Paginated response

### Custom Exceptions

- `ApiException` - Base exception class
- `NotFoundException` - 404 errors
- `ForbiddenException` - 403 errors
- `UnauthorizedException` - 401 errors
- `BadRequestException` - 400 errors
- `ConflictException` - 409 errors
- `ValidationException` - 422 errors

## Automatic Response Interceptor

The `ResponseInterceptor` automatically formats responses that aren't already formatted:

- **POST**: Returns `created()` response
- **PUT/PATCH**: Returns `success()` with "updated" message
- **DELETE**: Returns `success()` with "deleted" message
- **GET**: Returns `success()` response

## Error Handling

The `ApiExceptionFilter` automatically catches and formats all exceptions:

- Converts all exceptions to standardized error responses
- Logs errors for debugging
- Maintains consistent error format across the application

## Integration

The CommonModule is automatically imported in the main AppModule and provides:

- Global ResponseService injection
- Automatic response interceptor
- Global exception filter
- Consistent error handling

## Benefits

1. **Consistency**: All API responses follow the same format
2. **Maintainability**: Centralized response logic
3. **Type Safety**: Full TypeScript support
4. **Documentation**: Automatic Swagger/OpenAPI documentation
5. **Error Handling**: Standardized error responses
6. **Developer Experience**: Easy to use and understand
