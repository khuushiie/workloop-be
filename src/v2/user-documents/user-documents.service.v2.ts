import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { WorkflowDecision } from '../common/constants/workflow.constants';
import { FILES_STORAGE_PROVIDER } from '../files/files.constants';
import { IStorageProvider } from '../files/interfaces/storage-provider.interface';
import { MasterConfigServiceV2 } from '../master-config/master-config.service.v2';
import { OrganizationRepositoryV2 } from '../organization/organization.repository.v2';
import { PermissionRepositoryV2 } from '../rbac/repositories/permission.repository.v2';
import { PermissionCheckServiceV2 } from '../rbac/services/permission-check.service.v2';
import { PermissionCodeV2 } from '../common/constants/permission.constants';
import { UsersRepositoryV2 } from '../users/users.repository.v2';
import { ApprovalInstanceDocumentV2 } from '../workflow/schemas/approval-instance.schema.v2';
import { WorkflowServiceV2 } from '../workflow/workflow.service.v2';
import {
  CreateSelfDocumentDtoV2,
  CreateUserDocumentDtoV2,
  UpdateSelfDocumentDtoV2,
} from './dto/create-user-document.dto.v2';
import {
  DocumentApprovalItemDtoV2,
  DocumentApprovalListResponseDtoV2,
  UserDocumentListResponseDtoV2,
  UserDocumentResponseDtoV2,
} from './dto/user-document-response.dto.v2';
import { UserDocumentDocumentV2, UserDocumentStatus } from './schemas/user-document.schema.v2';
import { UserDocumentsRepositoryV2 } from './user-documents.repository.v2';

const USER_DOCUMENTS_PREFIX = 'user_documents';
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

export interface DocumentUserContext {
  sub: string;
  role?: string;
  organizationId?: string | null;
}

/**
 * Service for managing user documents with tenant-isolated S3 storage
 * and dynamic workflow approval for self-service changes.
 */
@Injectable()
export class UserDocumentsServiceV2 {
  private readonly logger = new Logger(UserDocumentsServiceV2.name);

  constructor(
    private readonly documentsRepository: UserDocumentsRepositoryV2,
    private readonly workflowService: WorkflowServiceV2,
    private readonly masterConfigService: MasterConfigServiceV2,
    private readonly usersRepository: UsersRepositoryV2,
    private readonly permissionRepository: PermissionRepositoryV2,
    private readonly permissionCheckService: PermissionCheckServiceV2,
    private readonly organizationRepository: OrganizationRepositoryV2,
    @Inject(FILES_STORAGE_PROVIDER)
    private readonly storage: IStorageProvider,
  ) {}

  // ============================================================
  // ADMIN: Upload document for a user (no workflow)
  // ============================================================

  /**
   * Admin uploads a document on behalf of a user. Directly set to 'active'.
   */
  async adminUploadDocument(
    dto: CreateUserDocumentDtoV2,
    file: Express.Multer.File,
    adminUser: DocumentUserContext,
  ): Promise<UserDocumentResponseDtoV2> {
    const organizationId = dto.organizationId || adminUser.organizationId;
    if (!organizationId) {
      throw new BadRequestException('Organization ID is required');
    }

    await this.validateDocumentType(dto.documentTypeId, organizationId);

    await this.documentsRepository.archiveOtherDocumentsOfSameType(
      dto.userId,
      dto.documentTypeId,
      organizationId,
    );
    this.validateFile(file);

    const { key, url } = await this.uploadToS3(
      file,
      organizationId,
      dto.userId,
      dto.documentTypeId,
    );

    try {
      const doc = await this.documentsRepository.create({
        userId: new Types.ObjectId(dto.userId),
        organizationId: new Types.ObjectId(organizationId),
        documentTypeId: new Types.ObjectId(dto.documentTypeId),
        fileName: file.originalname,
        fileKey: key,
        fileUrl: url,
        fileSize: file.size,
        mimeType: file.mimetype ?? 'application/octet-stream',
        status: 'active' as UserDocumentStatus,
        uploadedBy: new Types.ObjectId(adminUser.sub),
        isDeleted: false,
      });

      this.logger.log(`[adminUploadDocument] Document created: ${doc._id} for user ${dto.userId}`);
      return await this.mapToResponse(doc, organizationId);
    } catch (err) {
      this.logger.error(
        `[adminUploadDocument] Failed to create document in DB, cleaning up S3: ${(err as Error).message}`,
      );
      await this.storage.delete(key);
      throw err;
    }
  }

  // ============================================================
  // SELF: Upload new document (triggers workflow)
  // ============================================================

  /**
   * User uploads a new document for themselves. Triggers approval workflow.
   */
  async selfUploadDocument(
    dto: CreateSelfDocumentDtoV2,
    file: Express.Multer.File,
    user: DocumentUserContext,
  ): Promise<UserDocumentResponseDtoV2> {
    const organizationId = user.organizationId;
    if (!organizationId) {
      throw new BadRequestException('Organization ID is required');
    }

    await this.validateDocumentType(dto.documentTypeId, organizationId);
    this.validateFile(file);

    // Prevent duplicate active/pending documents of the same type for self-upload
    const { data: existing } = await this.documentsRepository.findByUserId(
      user.sub,
      organizationId,
      { documentTypeId: dto.documentTypeId },
    );
    const hasActiveOrPending = existing.some((d) =>
      ['active', 'pending_new', 'pending_update'].includes(d.status),
    );
    if (hasActiveOrPending) {
      throw new BadRequestException(
        'A document of this type already exists or has a pending request. Please update the existing document instead.',
      );
    }

    const { key, url } = await this.uploadToS3(file, organizationId, user.sub, dto.documentTypeId);

    try {
      const doc = await this.documentsRepository.create({
        userId: new Types.ObjectId(user.sub),
        organizationId: new Types.ObjectId(organizationId),
        documentTypeId: new Types.ObjectId(dto.documentTypeId),
        fileName: file.originalname,
        fileKey: key,
        fileUrl: url,
        fileSize: file.size,
        mimeType: file.mimetype ?? 'application/octet-stream',
        status: 'pending_new' as UserDocumentStatus,
        uploadedBy: new Types.ObjectId(user.sub),
        isDeleted: false,
      });

      this.logger.log(`[selfUploadDocument] Document created: ${doc._id}`);

      // Check if user is an Admin (can manage employees) to bypass workflow
      const canBypass = await this.permissionCheckService.hasPermissionByCode(
        user.sub,
        PermissionCodeV2.EMPLOYEE_MANAGEMENT_MANAGE,
      );

      if (canBypass) {
        this.logger.log(`[selfUploadDocument] User has manage permissions, bypassing workflow`);
        await this.validateDocumentType(dto.documentTypeId, organizationId);
        await this.documentsRepository.archiveOtherDocumentsOfSameType(
          user.sub,
          dto.documentTypeId,
          organizationId,
          doc._id as Types.ObjectId,
        );
        const updated = await this.documentsRepository.updateById(doc._id, {
          status: 'active',
        });
        return await this.mapToResponse(updated!, organizationId);
      }

      this.logger.log(`[selfUploadDocument] Initiating approval workflow`);
      const docTypeName = await this.getDocumentTypeName(dto.documentTypeId, organizationId);
      const instance = await this.initializeDocumentWorkflow(doc._id as Types.ObjectId, user, {
        documentType: docTypeName,
        fileName: file.originalname,
        action: 'add',
      });

      const updateFields: Record<string, unknown> = {
        approvalInstanceId: instance._id as Types.ObjectId,
      };

      if (instance.isCompleted && !instance.isRejected) {
        updateFields.status = 'active';
        this.logger.log(`[selfUploadDocument] Workflow auto-approved, setting status to active`);

        // Archive any existing documents since this one is now active
        await this.documentsRepository.archiveOtherDocumentsOfSameType(
          user.sub,
          dto.documentTypeId,
          organizationId,
          doc._id as Types.ObjectId,
        );
      }

      await this.documentsRepository.updateById(doc._id, updateFields);

      return await this.mapToResponse(
        (await this.documentsRepository.findById(doc._id))!,
        organizationId,
      );
    } catch (err) {
      this.logger.error(
        `[selfUploadDocument] Failed to create document in DB, cleaning up S3: ${(err as Error).message}`,
      );
      await this.storage.delete(key);
      throw err;
    }
  }

  // ============================================================
  // SELF: Update own document (triggers workflow)
  // ============================================================

  /**
   * User updates an existing document. Stores changes in pendingUpdate and triggers workflow.
   */
  async selfUpdateDocument(
    documentId: string,
    dto: UpdateSelfDocumentDtoV2,
    file: Express.Multer.File | undefined,
    user: DocumentUserContext,
  ): Promise<UserDocumentResponseDtoV2> {
    const organizationId = user.organizationId;
    if (!organizationId) {
      throw new BadRequestException('Organization ID is required');
    }

    const doc = await this.documentsRepository.findByIdAndOrg(documentId, organizationId);
    if (!doc) {
      throw new NotFoundException('Document not found');
    }
    if (doc.userId.toString() !== user.sub) {
      throw new ForbiddenException('You can only update your own documents');
    }
    if (doc.status === 'pending_update' || doc.status === 'pending_new') {
      throw new BadRequestException('This document itself is already pending.');
    }

    // Prevent multiple pending requests for the same document type
    const { data: existing } = await this.documentsRepository.findByUserId(
      user.sub,
      organizationId,
      { documentTypeId: doc.documentTypeId.toString() },
    );
    const hasPending = existing.some((d) => ['pending_new', 'pending_update'].includes(d.status));
    if (hasPending) {
      throw new BadRequestException(
        'A pending change request already exists for this document. Please wait for it to be processed.',
      );
    }

    const docTypeName = await this.getDocumentTypeName(
      dto.documentTypeId || doc.documentTypeId.toString(),
      organizationId,
    );

    let fileData: {
      fileKey: string;
      fileName: string;
      fileUrl: string;
      fileSize: number;
      mimeType: string;
    } | null = null;

    if (file) {
      this.validateFile(file);
      const { key, url } = await this.uploadToS3(
        file,
        organizationId,
        user.sub,
        dto.documentTypeId || doc.documentTypeId.toString(),
      );
      fileData = {
        fileKey: key,
        fileName: file.originalname,
        fileUrl: url,
        fileSize: file.size,
        mimeType: file.mimetype ?? 'application/octet-stream',
      };
    }

    if (
      !fileData &&
      (!dto.documentTypeId || dto.documentTypeId === doc.documentTypeId.toString())
    ) {
      this.logger.log(
        `[selfUpdateDocument] No changes detected for doc ${doc._id}, skipping workflow`,
      );
      return this.mapToResponse(doc, organizationId);
    }

    try {
      const dataToSave = {
        userId: doc.userId,
        organizationId: doc.organizationId,
        uploadedBy: new Types.ObjectId(user.sub),
        documentTypeId: dto.documentTypeId
          ? new Types.ObjectId(dto.documentTypeId)
          : doc.documentTypeId,
        fileKey: fileData?.fileKey || doc.fileKey,
        fileName: fileData?.fileName || doc.fileName,
        fileUrl: fileData?.fileUrl || doc.fileUrl,
        fileSize: fileData?.fileSize || doc.fileSize,
        mimeType: fileData?.mimeType || doc.mimeType,
        status: 'pending_update' as UserDocumentStatus,
      };

      // Create new document for update request
      const newDoc = await this.documentsRepository.create(dataToSave);

      this.logger.log(
        `[selfUpdateDocument] Created new pending doc ${newDoc._id} for update to ${doc._id}`,
      );

      // Check if user is an Admin (can manage employees) to bypass workflow
      const canBypass = await this.permissionCheckService.hasPermissionByCode(
        user.sub,
        PermissionCodeV2.EMPLOYEE_MANAGEMENT_MANAGE,
      );

      if (canBypass) {
        this.logger.log(`[selfUpdateDocument] User has manage permissions, bypassing workflow`);
        await this.validateDocumentType(newDoc.documentTypeId.toString(), organizationId);
        await this.documentsRepository.archiveOtherDocumentsOfSameType(
          user.sub,
          newDoc.documentTypeId,
          organizationId,
          newDoc._id as Types.ObjectId,
        );
        const updated = await this.documentsRepository.updateById(newDoc._id, {
          status: 'active',
        });
        return await this.mapToResponse(updated!, organizationId);
      }

      this.logger.log(`[selfUpdateDocument] Initiating approval workflow`);
      const instance = await this.initializeDocumentWorkflow(newDoc._id as Types.ObjectId, user, {
        documentType: docTypeName,
        fileName: newDoc.fileName,
        action: 'update',
        documentId: (newDoc._id as Types.ObjectId).toString(),
      });

      const updateFields: Partial<UserDocumentDocumentV2> = {
        approvalInstanceId: instance._id as Types.ObjectId,
      };

      if (instance.isCompleted && !instance.isRejected) {
        updateFields.status = 'active';
        this.logger.log(`[selfUpdateDocument] Workflow auto-approved, setting status to active`);

        // Archive any existing documents since this one is now active
        await this.documentsRepository.archiveOtherDocumentsOfSameType(
          user.sub,
          newDoc.documentTypeId,
          organizationId,
          newDoc._id as Types.ObjectId,
        );
      }

      const updatedDoc = await this.documentsRepository.updateById(newDoc._id, updateFields);
      return await this.mapToResponse(updatedDoc!, organizationId);
    } catch (err) {
      if (fileData) {
        this.logger.error(
          `[selfUpdateDocument] Failed to update document in DB, cleaning up S3: ${(err as Error).message}`,
        );
        await this.storage.delete(fileData.fileKey);
      }
      throw err;
    }
  }

  // ============================================================
  // QUERIES
  // ============================================================

  /**
   * Get documents for a specific user (admin view).
   */
  async getDocumentsForUser(
    userId: string,
    organizationId: string,
    options?: {
      page?: number;
      limit?: number;
      status?: string;
      documentTypeId?: string;
    },
  ): Promise<UserDocumentListResponseDtoV2> {
    const { data, total } = await this.documentsRepository.findByUserId(
      userId,
      organizationId,
      options,
    );

    const page = options?.page || 1;
    const limit = options?.limit || 10;
    const items = await Promise.all(data.map((d) => this.mapToResponse(d, organizationId)));

    return {
      data: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Get current user's own documents.
   */
  async getSelfDocuments(
    user: DocumentUserContext,
    options?: {
      page?: number;
      limit?: number;
      status?: string;
      documentTypeId?: string;
    },
  ): Promise<UserDocumentListResponseDtoV2> {
    if (!user.organizationId) {
      throw new BadRequestException('Organization ID is required');
    }
    return this.getDocumentsForUser(user.sub, user.organizationId, options);
  }

  /**
   * Get self approval requests (pending + history).
   */
  async getSelfApprovalRequests(
    user: DocumentUserContext,
    options?: { page?: number; limit?: number; status?: 'pending' | 'history' },
  ): Promise<UserDocumentListResponseDtoV2> {
    if (!user.organizationId) {
      throw new BadRequestException('Organization ID is required');
    }

    let statuses: UserDocumentStatus[];
    if (options?.status === 'pending') {
      statuses = ['pending_new', 'pending_update'];
    } else if (options?.status === 'history') {
      statuses = ['active', 'archived'];
    } else {
      statuses = ['pending_new', 'pending_update', 'active', 'archived'];
    }

    const filter = {
      page: options?.page,
      limit: options?.limit,
    };

    const { data } = await this.documentsRepository.findByUserId(user.sub, user.organizationId, {
      ...filter,
      status: undefined,
    });

    const filtered = data.filter(
      (d) => d.approvalInstanceId && statuses.includes(d.status as UserDocumentStatus),
    );

    const page = options?.page || 1;
    const limit = options?.limit || 10;
    const items = await Promise.all(
      filtered.map((d) => this.mapToResponse(d, user.organizationId!)),
    );

    return {
      data: items,
      total: filtered.length,
      page,
      limit,
      totalPages: Math.ceil(filtered.length / limit) || 1,
    };
  }

  // ============================================================
  // ADMIN APPROVALS
  // ============================================================

  /**
   * Get pending document approval requests for the organization.
   */
  async getAdminPendingDocuments(
    organizationId: string,
    options?: { page?: number; limit?: number },
  ): Promise<DocumentApprovalListResponseDtoV2> {
    const { data, total } = await this.documentsRepository.findByOrgAndStatuses(
      organizationId,
      ['pending_new', 'pending_update'],
      options,
    );

    const page = options?.page || 1;
    const limit = options?.limit || 10;
    const items = await Promise.all(data.map((d) => this.mapToApprovalItem(d, organizationId)));

    return {
      data: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Get historical (approved/rejected) document requests for the organization.
   */
  async getAdminDocumentHistory(
    organizationId: string,
    options?: { page?: number; limit?: number },
  ): Promise<DocumentApprovalListResponseDtoV2> {
    const { data, total } = await this.documentsRepository.findCompletedByOrg(
      organizationId,
      options,
    );

    const page = options?.page || 1;
    const limit = options?.limit || 10;
    const items = await Promise.all(data.map((d) => this.mapToApprovalItem(d, organizationId)));

    return {
      data: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Admin performs approve/reject action on a document change request.
   */
  async performAdminAction(
    documentId: string,
    decision: WorkflowDecision.APPROVED | WorkflowDecision.REJECTED,
    user: DocumentUserContext,
    remarks?: string,
  ): Promise<UserDocumentResponseDtoV2> {
    const organizationId = user.organizationId;
    if (!organizationId) {
      throw new BadRequestException('Organization ID is required');
    }

    const doc = await this.documentsRepository.findByIdAndOrg(documentId, organizationId);
    if (!doc) {
      throw new NotFoundException('Document not found');
    }

    if (doc.status !== 'pending_new' && doc.status !== 'pending_update') {
      throw new BadRequestException('This document does not have a pending change request');
    }

    if (!doc.approvalInstanceId) {
      throw new BadRequestException('No approval instance found for this document');
    }

    let instance: { isCompleted: boolean; isRejected: boolean };
    try {
      instance = await this.workflowService.performAction({
        instanceId: doc.approvalInstanceId,
        actorId: new Types.ObjectId(user.sub),
        decision,
        remarks,
      });
    } catch (err) {
      // If workflow already finished but document status didn't update (recovery case)
      if (err instanceof BadRequestException && err.message === 'Approval flow already completed') {
        // For new documents, requestId is doc._id
        const wfStatus = await this.workflowService.getStatus(doc._id.toString());
        if (wfStatus && wfStatus.isCompleted) {
          instance = wfStatus;
        } else {
          throw err;
        }
      } else {
        throw err;
      }
    }

    let updatedDoc: UserDocumentDocumentV2 | null;
    if (instance.isCompleted && !instance.isRejected) {
      updatedDoc = await this.documentsRepository.updateById(doc._id, {
        status: 'active',
      });

      if (updatedDoc) {
        // Archive other documents of same type now that this one is approved (works for both new and updates)
        await this.documentsRepository.archiveOtherDocumentsOfSameType(
          doc.userId,
          doc.documentTypeId,
          organizationId,
          doc._id as Types.ObjectId,
        );
      }
      this.logger.log(`[performAdminAction] Document ${doc._id} approved and marked active`);
    } else if (instance.isRejected) {
      updatedDoc = await this.documentsRepository.updateById(doc._id, {
        status: 'archived',
      });
      this.logger.log(`[performAdminAction] Document ${doc._id} rejected and marked archived`);
    } else {
      updatedDoc = await this.documentsRepository.findById(doc._id);
    }

    return this.mapToResponse(updatedDoc!, organizationId);
  }

  // ============================================================
  // DOWNLOAD
  // ============================================================

  /**
   * Generate a presigned download URL for a document.
   */
  async getDownloadUrl(
    documentId: string,
    user: DocumentUserContext,
  ): Promise<{ url: string; fileName: string }> {
    const doc = await this.documentsRepository.findById(documentId);
    if (!doc) {
      throw new NotFoundException('Document not found');
    }

    if (user.organizationId && doc.organizationId.toString() !== user.organizationId) {
      throw new ForbiddenException('You do not have access to this document');
    }

    const fileKey = doc.fileKey;
    const fileName = doc.fileName;

    const signedUrl = await this.storage.getSignedUrl(fileKey, 3600);
    return { url: signedUrl, fileName };
  }

  // ============================================================
  // DELETE (soft)
  // ============================================================

  /**
   * Soft-delete a document (admin only).
   */
  async deleteDocument(
    documentId: string,
    organizationId: string,
    user: DocumentUserContext,
  ): Promise<{ message: string }> {
    const doc = await this.documentsRepository.findByIdAndOrg(documentId, organizationId);
    if (!doc) {
      throw new NotFoundException('Document not found');
    }

    // If there's a pending workflow, try to cancel it
    if (doc.approvalInstanceId) {
      try {
        await this.workflowService.performAction({
          instanceId: doc.approvalInstanceId,
          actorId: new Types.ObjectId(user.sub),
          decision: WorkflowDecision.CANCELLED,
          remarks: 'Document deleted by admin',
        });
      } catch (err) {
        // If it's already completed or error, log and continue deletion
        this.logger.warn(
          `[deleteDocument] Could not cancel workflow ${doc.approvalInstanceId}: ${(err as Error).message}`,
        );
      }
    }

    await this.documentsRepository.softDelete(doc._id);
    this.logger.log(`[deleteDocument] Document ${doc._id} soft-deleted`);
    return { message: 'Document deleted successfully' };
  }

  // ============================================================
  // PRIVATE HELPERS
  // ============================================================

  /**
   * Upload file to S3 with tenant-isolated key pattern.
   */
  private async uploadToS3(
    file: Express.Multer.File,
    organizationId: string,
    userId: string,
    documentTypeId: string,
  ): Promise<{ key: string; url: string }> {
    if (!file?.buffer) {
      throw new BadRequestException('No file provided');
    }

    const sanitizedName = file.originalname
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/\.{2,}/g, '.');

    // Fetch orgCode to use in path instead of orgId
    const org = await this.organizationRepository.findById(organizationId);
    const orgPathSegment = org?.code || organizationId;

    const key = `${USER_DOCUMENTS_PREFIX}/${orgPathSegment}/${userId}/${documentTypeId}_${Date.now()}_${sanitizedName}`;

    const result = await this.storage.upload({
      key,
      buffer: file.buffer,
      contentType: file.mimetype ?? 'application/octet-stream',
    });

    return { key, url: result.url };
  }

  /**
   * Validate that the document type ID exists and is active in master config.
   */
  private async validateDocumentType(
    documentTypeId: string,
    organizationId: string,
  ): Promise<void> {
    const config = await this.masterConfigService.findOne(documentTypeId, organizationId);
    if (!config) {
      throw new NotFoundException(`Document type with ID ${documentTypeId} not found`);
    }
    if (!config.isActive) {
      throw new BadRequestException('This document type is currently disabled');
    }
  }

  private async getDocumentTypeName(
    documentTypeId: string,
    organizationId: string,
  ): Promise<string> {
    const config = await this.masterConfigService.findOne(documentTypeId, organizationId);
    return config?.displayName ?? 'Unknown';
  }

  /**
   * Get the moduleId for document workflow (uses EMPLOYEE_PROFILE permission).
   */
  private async getDocumentWorkflowModuleId(): Promise<Types.ObjectId> {
    const permission = await this.permissionRepository.findByCode('EMPLOYEE_PROFILE');
    if (!permission?._id) {
      throw new NotFoundException('EMPLOYEE_PROFILE permission not found for workflow');
    }
    return permission._id as Types.ObjectId;
  }

  /**
   * Initialize a workflow for a document change request.
   */
  private async initializeDocumentWorkflow(
    documentId: Types.ObjectId,
    user: DocumentUserContext,
    metadata: Record<string, unknown>,
  ): Promise<ApprovalInstanceDocumentV2> {
    const moduleId = await this.getDocumentWorkflowModuleId();

    return this.workflowService.initializeWorkflow({
      organizationId: user.organizationId ?? null,
      moduleId,
      requestId: documentId,
      requesterId: new Types.ObjectId(user.sub),
      metadata,
    });
  }

  /**
   * Map a document DB record to the API response DTO.
   */
  private async mapToResponse(
    doc: UserDocumentDocumentV2,
    organizationId: string,
  ): Promise<UserDocumentResponseDtoV2> {
    const docTypeName = await this.getDocumentTypeName(
      doc.documentTypeId.toString(),
      organizationId,
    );

    let approvalStatus: string | null = null;
    let approvalStatusLabel: string | null = null;
    let currentActorIds: string[] = [];
    if (doc.approvalInstanceId) {
      const wfStatus = await this.workflowService.getStatusByInstanceId(doc.approvalInstanceId);
      if (wfStatus) {
        approvalStatus = wfStatus.status;
        approvalStatusLabel = wfStatus.statusLabel;
        currentActorIds = wfStatus.currentActorIds ?? [];
      }
    }

    const uploaderName = await this.resolveUserName(doc.uploadedBy.toString());

    return {
      id: (doc._id as Types.ObjectId).toString(),
      userId: doc.userId.toString(),
      documentTypeId: doc.documentTypeId.toString(),
      documentTypeName: docTypeName,
      fileName: doc.fileName,
      status: doc.status,
      approvalStatus,
      approvalStatusLabel,
      currentActorIds,
      uploadedByName: uploaderName,
      createdAt: (doc as unknown as { createdAt: Date }).createdAt,
    };
  }

  /**
   * Map to approval item with employee info.
   */
  private async mapToApprovalItem(
    doc: UserDocumentDocumentV2,
    organizationId: string,
  ): Promise<DocumentApprovalItemDtoV2> {
    const base = await this.mapToResponse(doc, organizationId);
    const profiles = await this.usersRepository.findProfilesByUserIds([doc.userId]);
    const user = await this.usersRepository.findById(doc.userId.toString());

    let employeeName = '';
    if (profiles.length > 0) {
      const profile = profiles[0] as unknown as Record<string, unknown>;
      const first = (profile.firstName as string) || '';
      const last = (profile.lastName as string) || '';
      employeeName = `${first} ${last}`.trim();
    }

    return {
      ...base,
      employeeName,
      employeeEmail: user?.workEmail ?? '',
      employeeId: user?._id?.toString() ?? '',
    };
  }

  private async resolveUserName(userId: string): Promise<string> {
    try {
      const profiles = await this.usersRepository.findProfilesByUserIds([userId]);
      if (profiles.length > 0) {
        const profile = profiles[0] as unknown as Record<string, unknown>;
        const first = (profile.firstName as string) || '';
        const last = (profile.lastName as string) || '';
        return `${first} ${last}`.trim() || 'Unknown';
      }
      return 'Unknown';
    } catch {
      return 'Unknown';
    }
  }

  /**
   * Validate file size and MIME type.
   */
  private validateFile(file: Express.Multer.File): void {
    if (!file) {
      throw new BadRequestException('No file provided');
    }

    if (file.size > MAX_FILE_SIZE) {
      throw new BadRequestException('File size exceeds the 10MB limit');
    }

    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      throw new BadRequestException(
        `Invalid file type: ${file.mimetype}. Allowed types: PDF, JPG, PNG, DOC, DOCX`,
      );
    }
  }
}
