import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IAuthenticatedRequest, JwtAuthGuardV2, PermissionCodeV2 } from '../common';
import { PermissionGuardV2 } from '../rbac/guards/permission.guard.v2';
import { RequirePermissionV2 } from '../rbac/decorators/require-permission.decorator.v2';
import { UserDocumentsServiceV2 } from './user-documents.service.v2';
import {
  AdminDocumentApprovalFilterDtoV2,
  CreateSelfDocumentDtoV2,
  CreateUserDocumentDtoV2,
  DocumentApprovalListResponseDtoV2,
  PerformDocumentActionDtoV2,
  UpdateSelfDocumentDtoV2,
  UserDocumentFilterDtoV2,
  UserDocumentListResponseDtoV2,
  UserDocumentResponseDtoV2,
} from './dto';

@ApiTags('User Documents V2')
@Controller('v2/user-documents')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
@ApiBearerAuth('access-token')
export class UserDocumentsControllerV2 {
  constructor(private readonly documentsService: UserDocumentsServiceV2) {}

  // ============================================================
  // ADMIN ENDPOINTS
  // ============================================================

  @Post()
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_MANAGEMENT_MANAGE)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Admin: Upload a document for a user',
    description:
      'Upload a document on behalf of a user during employee creation or management. No workflow triggered.',
  })
  @ApiResponse({
    status: 201,
    description: 'Document created',
    type: UserDocumentResponseDtoV2,
  })
  adminUpload(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: CreateUserDocumentDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<UserDocumentResponseDtoV2> {
    return this.documentsService.adminUploadDocument(dto, file, req.user);
  }

  @Get('user/:userId')
  @RequirePermissionV2(
    PermissionCodeV2.EMPLOYEE_MANAGEMENT_VIEW,
    PermissionCodeV2.EMPLOYEE_MANAGEMENT_MANAGE,
  )
  @ApiOperation({ summary: 'Admin: Get all documents for a user' })
  @ApiParam({ name: 'userId', description: 'Target user ID' })
  @ApiResponse({ status: 200, type: UserDocumentListResponseDtoV2 })
  getDocumentsForUser(
    @Param('userId') userId: string,
    @Query() filter: UserDocumentFilterDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<UserDocumentListResponseDtoV2> {
    const orgId = req.user?.organizationId;
    if (!orgId) {
      throw new BadRequestException('Organization ID is required');
    }
    return this.documentsService.getDocumentsForUser(userId, orgId, {
      page: filter.page,
      limit: filter.limit,
      status: filter.status,
      documentTypeId: filter.documentTypeId,
    });
  }

  @Delete(':id')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_MANAGEMENT_MANAGE)
  @ApiOperation({ summary: 'Admin: Soft-delete a document' })
  @ApiParam({ name: 'id', description: 'Document ID' })
  @ApiResponse({ status: 200, description: 'Document deleted' })
  deleteDocument(
    @Param('id') id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<{ message: string }> {
    const orgId = req.user?.organizationId;
    if (!orgId) {
      throw new BadRequestException('Organization ID is required');
    }
    return this.documentsService.deleteDocument(id, orgId, req.user);
  }

  // ============================================================
  // ADMIN APPROVAL ENDPOINTS
  // ============================================================

  @Get('admin/pending')
  @RequirePermissionV2(
    PermissionCodeV2.EMPLOYEE_SERVICE_VIEW,
    PermissionCodeV2.EMPLOYEE_SERVICE_MANAGE,
  )
  @ApiOperation({ summary: 'Admin: Get pending document approval requests' })
  @ApiResponse({ status: 200, type: DocumentApprovalListResponseDtoV2 })
  getAdminPending(
    @Query() filter: AdminDocumentApprovalFilterDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<DocumentApprovalListResponseDtoV2> {
    const orgId = req.user?.organizationId;
    if (!orgId) {
      throw new BadRequestException('Organization ID is required');
    }
    return this.documentsService.getAdminPendingDocuments(orgId, {
      page: filter.page,
      limit: filter.limit,
    });
  }

  @Get('admin/history')
  @RequirePermissionV2(
    PermissionCodeV2.EMPLOYEE_SERVICE_VIEW,
    PermissionCodeV2.EMPLOYEE_SERVICE_MANAGE,
  )
  @ApiOperation({ summary: 'Admin: Get document approval history' })
  @ApiResponse({ status: 200, type: DocumentApprovalListResponseDtoV2 })
  getAdminHistory(
    @Query() filter: AdminDocumentApprovalFilterDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<DocumentApprovalListResponseDtoV2> {
    const orgId = req.user?.organizationId;
    if (!orgId) {
      throw new BadRequestException('Organization ID is required');
    }
    return this.documentsService.getAdminDocumentHistory(orgId, {
      page: filter.page,
      limit: filter.limit,
    });
  }

  @Patch('admin/:id/action')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_SERVICE_MANAGE)
  @ApiOperation({
    summary: 'Admin: Approve or reject a document change request',
  })
  @ApiParam({ name: 'id', description: 'Document ID' })
  @ApiResponse({ status: 200, type: UserDocumentResponseDtoV2 })
  performAdminAction(
    @Param('id') id: string,
    @Body() dto: PerformDocumentActionDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<UserDocumentResponseDtoV2> {
    return this.documentsService.performAdminAction(id, dto.decision, req.user, dto.remarks);
  }

  // ============================================================
  // SELF-SERVICE ENDPOINTS
  // ============================================================

  @Post('self')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_PROFILE_MANAGE)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Self: Upload a new document (triggers workflow)',
    description: 'User uploads their own document. An approval workflow is initiated.',
  })
  @ApiResponse({ status: 201, type: UserDocumentResponseDtoV2 })
  selfUpload(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: CreateSelfDocumentDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<UserDocumentResponseDtoV2> {
    return this.documentsService.selfUploadDocument(dto, file, req.user);
  }

  @Put('self/:id')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_PROFILE_MANAGE)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Self: Update own document (triggers workflow)',
    description:
      'User updates an existing document. Changes are stored as pending and an approval workflow is initiated.',
  })
  @ApiParam({ name: 'id', description: 'Document ID' })
  @ApiResponse({ status: 200, type: UserDocumentResponseDtoV2 })
  selfUpdate(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UpdateSelfDocumentDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<UserDocumentResponseDtoV2> {
    return this.documentsService.selfUpdateDocument(id, dto, file, req.user);
  }

  @Get('self')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_PROFILE_VIEW)
  @ApiOperation({ summary: 'Self: Get my documents' })
  @ApiResponse({ status: 200, type: UserDocumentListResponseDtoV2 })
  getSelfDocuments(
    @Query() filter: UserDocumentFilterDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<UserDocumentListResponseDtoV2> {
    return this.documentsService.getSelfDocuments(req.user, {
      page: filter.page,
      limit: filter.limit,
      status: filter.status,
      documentTypeId: filter.documentTypeId,
    });
  }

  @Get('self/approval-requests')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_PROFILE_VIEW)
  @ApiOperation({
    summary: 'Self: Get my document approval requests (pending + history)',
  })
  @ApiResponse({ status: 200, type: UserDocumentListResponseDtoV2 })
  getSelfApprovalRequests(
    @Query() filter: AdminDocumentApprovalFilterDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<UserDocumentListResponseDtoV2> {
    return this.documentsService.getSelfApprovalRequests(req.user, {
      page: filter.page,
      limit: filter.limit,
      status: filter.status,
    });
  }

  // ============================================================
  // SHARED ENDPOINTS
  // ============================================================

  @Get('download/:id')
  @ApiOperation({ summary: 'Get presigned download URL for a document' })
  @ApiParam({ name: 'id', description: 'Document ID' })
  @ApiResponse({ status: 200, description: 'Presigned URL and filename' })
  getDownloadUrl(
    @Param('id') id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<{ url: string; fileName: string }> {
    return this.documentsService.getDownloadUrl(id, req.user);
  }
}
