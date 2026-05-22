import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Response shape for a single user document.
 */
export class UserDocumentResponseDtoV2 {
  @ApiProperty() id!: string;
  @ApiProperty() userId!: string;
  @ApiProperty() documentTypeId!: string;
  @ApiPropertyOptional() documentTypeName?: string;
  @ApiProperty() fileName!: string;
  @ApiProperty() status!: string;
  @ApiPropertyOptional() approvalStatus?: string | null;
  @ApiPropertyOptional() approvalStatusLabel?: string | null;
  @ApiPropertyOptional() currentActorIds?: string[];
  @ApiPropertyOptional() uploadedByName?: string;
  @ApiProperty() createdAt!: Date;
}

/**
 * Paginated response for document listings.
 */
export class UserDocumentListResponseDtoV2 {
  @ApiProperty({ type: [UserDocumentResponseDtoV2] })
  data!: UserDocumentResponseDtoV2[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() totalPages!: number;
}

/**
 * Response for admin approval list items (enriched with user info).
 */
export class DocumentApprovalItemDtoV2 extends UserDocumentResponseDtoV2 {
  @ApiPropertyOptional() employeeName?: string;
  @ApiPropertyOptional() employeeEmail?: string;
  @ApiPropertyOptional() employeeId?: string;
}

export class DocumentApprovalListResponseDtoV2 {
  @ApiProperty({ type: [DocumentApprovalItemDtoV2] })
  data!: DocumentApprovalItemDtoV2[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() totalPages!: number;
}
