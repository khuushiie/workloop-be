import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsMongoId, IsNotEmpty, IsOptional } from 'class-validator';

/**
 * DTO for admin uploading a document on behalf of a user (no workflow).
 * File is sent as multipart; this covers the JSON fields.
 */
export class CreateUserDocumentDtoV2 {
  @ApiProperty({
    description: 'Target user ID',
    example: '507f1f77bcf86cd799439011',
  })
  @IsMongoId()
  @IsNotEmpty()
  userId!: string;

  @ApiProperty({
    description: 'Document type from master config',
    example: '507f1f77bcf86cd799439012',
  })
  @IsMongoId()
  @IsNotEmpty()
  documentTypeId!: string;

  @ApiPropertyOptional({
    description: 'Organization ID (inferred from JWT for org users)',
  })
  @IsMongoId()
  @IsOptional()
  organizationId?: string;
}

/**
 * DTO for a user uploading/adding their own document (triggers workflow).
 */
export class CreateSelfDocumentDtoV2 {
  @ApiProperty({
    description: 'Document type from master config',
    example: '507f1f77bcf86cd799439012',
  })
  @IsMongoId()
  @IsNotEmpty()
  documentTypeId!: string;
}

/**
 * DTO for a user updating their own document (triggers workflow).
 */
export class UpdateSelfDocumentDtoV2 {
  @ApiPropertyOptional({ description: 'New document type (if changing)' })
  @IsMongoId()
  @IsOptional()
  documentTypeId?: string;
}
