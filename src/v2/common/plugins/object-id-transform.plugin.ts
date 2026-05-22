import { PipelineStage, Query, Schema, Types } from 'mongoose';

/**
 * Mongoose Plugin: Auto ObjectId Transformation
 *
 * This plugin automatically converts string ObjectIds to ObjectId instances
 * for ALL Mongoose operations (find, update, save, etc.) globally.
 *
 * Usage:
 * 1. Apply to individual schema: schema.plugin(objectIdTransformPlugin, { fields: ['userId', 'roleId'] })
 * 2. Apply globally in app.module.ts: mongoose.plugin(objectIdTransformPlugin, { fields: [...] })
 */

export interface ObjectIdTransformOptions {
  /** Fields that should be converted to ObjectId */
  fields: string[];
  /** Also convert date string fields (optional) */
  dateFields?: string[];
}

/**
 * Regex pattern for valid 24-character hex string (MongoDB ObjectId format)
 */
const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

/**
 * Convert a value to ObjectId if it's a valid 24-character hex string
 *
 * Note: Types.ObjectId.isValid() returns true for any 12-character string,
 * which can lead to false positives. We use explicit hex pattern matching
 * to ensure only valid ObjectId strings are converted.
 */
function toObjectId(value: unknown): Types.ObjectId | unknown {
  if (value === null || value === undefined) return value;
  if (value instanceof Types.ObjectId) return value;
  if (typeof value === 'string' && OBJECT_ID_REGEX.test(value)) {
    return new Types.ObjectId(value);
  }
  return value;
}

/**
 * Convert a value to Date if it's a valid date string
 */
function toDate(value: unknown): Date | unknown {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value);
    if (!isNaN(date.getTime())) return date;
  }
  return value;
}

/**
 * Transform query conditions recursively
 */
function transformQueryConditions(
  conditions: Record<string, unknown>,
  objectIdFields: string[],
  dateFields: string[] = [],
): void {
  for (const key of Object.keys(conditions)) {
    const value = conditions[key];

    // Handle _id specially (always convert)
    if (key === '_id') {
      if (value instanceof Types.ObjectId) {
        continue;
      } else if (typeof value === 'string') {
        conditions[key] = toObjectId(value);
      } else if (value && typeof value === 'object') {
        transformOperators(conditions, key, value as Record<string, unknown>, toObjectId);
      }
      continue;
    }

    // Handle ObjectId fields
    if (objectIdFields.includes(key)) {
      if (value instanceof Types.ObjectId) {
        continue;
      } else if (typeof value === 'string') {
        conditions[key] = toObjectId(value);
      } else if (value && typeof value === 'object') {
        transformOperators(conditions, key, value as Record<string, unknown>, toObjectId);
      }
      continue;
    }

    // Handle Date fields
    if (dateFields.includes(key)) {
      if (value instanceof Date) {
        continue;
      } else if (typeof value === 'string' || typeof value === 'number') {
        conditions[key] = toDate(value);
      } else if (value && typeof value === 'object') {
        transformOperators(conditions, key, value as Record<string, unknown>, toDate);
      }
      continue;
    }

    // Handle nested $and, $or, $nor
    if (key === '$and' || key === '$or' || key === '$nor') {
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item && typeof item === 'object') {
            transformQueryConditions(item as Record<string, unknown>, objectIdFields, dateFields);
          }
        }
      }
    }
  }
}

/**
 * Transform query operators ($in, $eq, $ne, $gt, $lt, etc.)
 */
function transformOperators(
  conditions: Record<string, unknown>,
  key: string,
  operators: Record<string, unknown>,
  converter: (value: unknown) => unknown,
): void {
  if (operators instanceof Types.ObjectId) {
    conditions[key] = operators;
    return;
  }

  if (operators instanceof Date) {
    conditions[key] = operators;
    return;
  }

  const transformed = { ...operators };

  // Array operators
  if (transformed.$in && Array.isArray(transformed.$in)) {
    transformed.$in = transformed.$in.map(converter);
  }
  if (transformed.$nin && Array.isArray(transformed.$nin)) {
    transformed.$nin = transformed.$nin.map(converter);
  }

  // Comparison operators
  const comparisonOps = ['$eq', '$ne', '$gt', '$gte', '$lt', '$lte'];
  for (const op of comparisonOps) {
    if (op in transformed) {
      transformed[op] = converter(transformed[op]);
    }
  }

  conditions[key] = transformed;
}

/**
 * Transform update data
 */
function transformUpdateData(
  update: Record<string, unknown>,
  objectIdFields: string[],
  dateFields: string[] = [],
): void {
  // Handle $set operator
  if (update.$set && typeof update.$set === 'object') {
    transformDocumentFields(update.$set as Record<string, unknown>, objectIdFields, dateFields);
  }

  // Handle $unset, $push, $pull, etc. if needed
  if (update.$push && typeof update.$push === 'object') {
    transformDocumentFields(update.$push as Record<string, unknown>, objectIdFields, dateFields);
  }

  // Handle direct field updates (no operator)
  const operatorKeys = Object.keys(update).filter((k) => k.startsWith('$'));
  if (operatorKeys.length === 0) {
    transformDocumentFields(update, objectIdFields, dateFields);
  }
}

/**
 * Transform document fields
 */
function transformDocumentFields(
  doc: Record<string, unknown>,
  objectIdFields: string[],
  dateFields: string[] = [],
): void {
  for (const field of objectIdFields) {
    if (field in doc) {
      const value = doc[field];
      if (Array.isArray(value)) {
        doc[field] = value.map(toObjectId);
      } else {
        doc[field] = toObjectId(value);
      }
    }
  }

  for (const field of dateFields) {
    if (field in doc) {
      doc[field] = toDate(doc[field]);
    }
  }
}

/**
 * Mongoose Plugin for automatic ObjectId and Date transformation
 */
export function objectIdTransformPlugin(schema: Schema, options: ObjectIdTransformOptions): void {
  const { fields: objectIdFields, dateFields = [] } = options;

  // ========================================
  // QUERY MIDDLEWARE (find, findOne, etc.)
  // ========================================

  const queryMethods: (
    | 'find'
    | 'findOne'
    | 'findOneAndUpdate'
    | 'findOneAndDelete'
    | 'findOneAndReplace'
    | 'updateOne'
    | 'updateMany'
    | 'deleteOne'
    | 'deleteMany'
    | 'countDocuments'
  )[] = [
    'find',
    'findOne',
    'findOneAndUpdate',
    'findOneAndDelete',
    'findOneAndReplace',
    'updateOne',
    'updateMany',
    'deleteOne',
    'deleteMany',
    'countDocuments',
  ];

  for (const method of queryMethods) {
    schema.pre(method, function (this: Query<unknown, unknown>, next: () => void) {
      const filter = this.getFilter();
      if (filter && typeof filter === 'object') {
        transformQueryConditions(filter, objectIdFields, dateFields);
      }

      // Handle update operations
      const update = this.getUpdate?.();
      if (update && typeof update === 'object') {
        transformUpdateData(update as Record<string, unknown>, objectIdFields, dateFields);
      }

      next();
    });
  }

  // ========================================
  // DOCUMENT MIDDLEWARE (save)
  // ========================================

  schema.pre('save', function (next) {
    const doc = this.toObject();
    transformDocumentFields(doc, objectIdFields, dateFields);

    // Apply transformed values back to document
    for (const field of objectIdFields) {
      if (field in doc && doc[field] !== undefined) {
        (this as Record<string, unknown>)[field] = doc[field];
      }
    }
    for (const field of dateFields) {
      if (field in doc && doc[field] !== undefined) {
        (this as Record<string, unknown>)[field] = doc[field];
      }
    }

    next();
  });

  // ========================================
  // AGGREGATE MIDDLEWARE
  // ========================================

  schema.pre('aggregate', function (next) {
    const pipeline = this.pipeline();

    for (const stage of pipeline as PipelineStage[]) {
      if ('$match' in stage && stage.$match) {
        transformQueryConditions(
          stage.$match as Record<string, unknown>,
          objectIdFields,
          dateFields,
        );
      }
      if (
        '$lookup' in stage &&
        stage.$lookup &&
        'pipeline' in stage.$lookup &&
        stage.$lookup.pipeline
      ) {
        for (const subStage of stage.$lookup.pipeline as PipelineStage[]) {
          if ('$match' in subStage && subStage.$match) {
            transformQueryConditions(
              subStage.$match as Record<string, unknown>,
              objectIdFields,
              dateFields,
            );
          }
        }
      }
    }

    next();
  });
}

/**
 * Default fields commonly used as ObjectId references
 */
export const COMMON_OBJECT_ID_FIELDS = [
  'userId',
  'roleId',
  'reportingManagerId',
  'functionalManagerId',
  'employmentType',
  'workMode',
  'createdBy',
  'updatedBy',
];

/**
 * Default date fields
 */
export const COMMON_DATE_FIELDS = [
  'dob',
  'joinDate',
  'exitDate',
  'startDate',
  'endDate',
  'effectiveFrom',
  'effectiveTo',
  'createdAt',
  'updatedAt',
];
