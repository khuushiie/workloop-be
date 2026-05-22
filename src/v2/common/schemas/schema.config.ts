import { SchemaOptions } from 'mongoose';

/**
 * V2 Schema Configuration
 * Strict schema options to enforce type safety
 */

/**
 * Interface for transformed document
 */
interface TransformedDoc {
  _id?: { toString: () => string };
  id?: string;
  [key: string]: unknown;
}

/**
 * Default schema options for all V2 schemas
 * Enforces strict mode to reject any fields not defined in schema
 */
export const V2_SCHEMA_OPTIONS: SchemaOptions = {
  // Reject any fields not defined in schema
  strict: true,

  // Throw error on invalid paths in queries
  strictQuery: true,

  // Auto-manage createdAt and updatedAt
  timestamps: true,

  // Use ObjectId for _id (default, but explicit)
  _id: true,

  // Don't add __v version key (optional - set to true if you need optimistic locking)
  versionKey: false,

  // Convert ObjectId and Date to their proper types on get
  toJSON: {
    virtuals: true,
    transform: (_doc: unknown, ret: TransformedDoc): TransformedDoc => {
      // Convert _id ObjectId to string id
      if (ret._id) {
        ret.id = ret._id.toString();
        delete ret._id;
      }
      return ret;
    },
  },
  toObject: {
    virtuals: true,
    transform: (_doc: unknown, ret: TransformedDoc): TransformedDoc => {
      if (ret._id) {
        ret.id = ret._id.toString();
        delete ret._id;
      }
      return ret;
    },
  },
};

/**
 * Schema options for embedded/sub-documents
 */
export const V2_SUBDOCUMENT_OPTIONS: SchemaOptions = {
  _id: false,
  strict: true,
};
