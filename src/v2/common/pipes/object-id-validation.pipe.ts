import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { Types } from 'mongoose';

/**
 * Pipe to validate and transform a single string parameter to MongoDB ObjectId
 * Use this for route parameters like :id
 *
 * @example
 * ```typescript
 * @Get(':id')
 * async findOne(@Param('id', ObjectIdValidationPipe) id: Types.ObjectId) {
 *   return this.service.findById(id);
 * }
 * ```
 */
@Injectable()
export class ObjectIdValidationPipe implements PipeTransform<string, Types.ObjectId> {
  transform(value: string, metadata: ArgumentMetadata): Types.ObjectId {
    if (!value) {
      throw new BadRequestException(`${metadata.data || 'ID'} is required`);
    }

    if (!Types.ObjectId.isValid(value)) {
      throw new BadRequestException(`Invalid ${metadata.data || 'ID'} format: ${value}`);
    }

    return new Types.ObjectId(value);
  }
}

/**
 * Pipe to validate and transform optional string parameter to MongoDB ObjectId
 * Returns undefined if value is empty/null
 *
 * @example
 * ```typescript
 * @Get()
 * async findByManager(@Query('managerId', OptionalObjectIdPipe) managerId?: Types.ObjectId) {
 *   return this.service.findByManager(managerId);
 * }
 * ```
 */
@Injectable()
export class OptionalObjectIdPipe
  implements PipeTransform<string | undefined, Types.ObjectId | undefined>
{
  transform(value: string | undefined, metadata: ArgumentMetadata): Types.ObjectId | undefined {
    if (!value || value === '' || value === 'undefined' || value === 'null') {
      return undefined;
    }

    if (!Types.ObjectId.isValid(value)) {
      throw new BadRequestException(`Invalid ${metadata.data || 'ID'} format: ${value}`);
    }

    return new Types.ObjectId(value);
  }
}

/**
 * Pipe to validate and transform comma-separated string to array of ObjectIds
 * Useful for query parameters with multiple IDs
 *
 * @example
 * ```typescript
 * @Get()
 * async findByIds(@Query('ids', ObjectIdArrayPipe) ids: Types.ObjectId[]) {
 *   return this.service.findByIds(ids);
 * }
 * // URL: /users?ids=507f1f77bcf86cd799439011,507f1f77bcf86cd799439012
 * ```
 */
@Injectable()
export class ObjectIdArrayPipe implements PipeTransform<string | string[], Types.ObjectId[]> {
  transform(value: string | string[], metadata: ArgumentMetadata): Types.ObjectId[] {
    if (!value) {
      return [];
    }

    // Handle comma-separated string
    const ids = typeof value === 'string' ? value.split(',').map((s) => s.trim()) : value;

    const result: Types.ObjectId[] = [];
    const invalidIds: string[] = [];

    for (const id of ids) {
      if (id && id !== '') {
        if (Types.ObjectId.isValid(id)) {
          result.push(new Types.ObjectId(id));
        } else {
          invalidIds.push(id);
        }
      }
    }

    if (invalidIds.length > 0) {
      throw new BadRequestException(
        `Invalid ${metadata.data || 'ID'} format for: ${invalidIds.join(', ')}`,
      );
    }

    return result;
  }
}
