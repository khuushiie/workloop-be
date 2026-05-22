import { registerDecorator, ValidationOptions } from 'class-validator';
import { Types } from 'mongoose';

/**
 * Validates that a value is a valid MongoDB ObjectId string.
 * Mongoose handles string-to-ObjectId conversion automatically.
 */
export function IsObjectId(validationOptions?: ValidationOptions): PropertyDecorator {
  return function (object: object, propertyName: string | symbol): void {
    registerDecorator({
      name: 'isObjectId',
      target: object.constructor,
      propertyName: propertyName.toString(),
      options: {
        message: `${propertyName.toString()} must be a valid MongoDB ObjectId`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown): boolean {
          if (value === undefined || value === null || value === '') {
            return true; // Let @IsOptional handle empty values
          }

          // Check if it's already an ObjectId instance
          if (value instanceof Types.ObjectId) {
            return true;
          }

          // Check if it's a valid ObjectId string
          if (typeof value === 'string') {
            return Types.ObjectId.isValid(value);
          }

          return false;
        },
      },
    });
  };
}

/**
 * Validates that a value is an array of valid MongoDB ObjectId strings
 */
export function IsObjectIdArray(validationOptions?: ValidationOptions): PropertyDecorator {
  return function (object: object, propertyName: string | symbol): void {
    registerDecorator({
      name: 'isObjectIdArray',
      target: object.constructor,
      propertyName: propertyName.toString(),
      options: {
        message: `${propertyName.toString()} must be an array of valid MongoDB ObjectIds`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown): boolean {
          if (value === undefined || value === null) {
            return true; // Let @IsOptional handle empty values
          }

          if (!Array.isArray(value)) {
            return false;
          }

          return value.every((item) => {
            if (item instanceof Types.ObjectId) {
              return true;
            }
            if (typeof item === 'string') {
              return Types.ObjectId.isValid(item);
            }
            return false;
          });
        },
      },
    });
  };
}
