import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { IStorageProvider } from './interfaces/storage-provider.interface';
import { FILES_STORAGE_PROVIDER } from './files.constants';
import { UserRole } from '../users/schemas';

/** User context from JWT for org-scoped document access */
export interface FileListUserContext {
  role: string;
  organizationId: string | null;
}

const PROFILE_IMAGES_PREFIX = 'profile_images';
const ORGANIZATION_IMAGES_PREFIX = 'organization_images';
const DOCUMENTS_PREFIX = 'Documents';
const PAYMENT_PROOFS_PREFIX = 'payment_proofs';
const DOCUMENTS_GLOBAL_SUBPATH = 'global'; // SuperAdmin uploads when orgId is null
const ALLOWED_LIST_PREFIXES = [
  DOCUMENTS_PREFIX,
  PROFILE_IMAGES_PREFIX,
  ORGANIZATION_IMAGES_PREFIX,
  PAYMENT_PROOFS_PREFIX,
];

@Injectable()
export class FilesServiceV2 {
  constructor(
    @Inject(FILES_STORAGE_PROVIDER)
    private readonly storage: IStorageProvider,
  ) {}

  /**
   * Upload organization logo/image. Key: organization_images/{timestamp}-{random}.{ext}
   * Use when creating/updating an organization during onboarding. Returns storage URL to save in DB.
   */
  async uploadOrganizationLogo(file: Express.Multer.File): Promise<{
    message: string;
    fileUrl: string;
    unsignedUrl: string;
    signedUrl: string;
  }> {
    if (!file?.buffer) {
      throw new BadRequestException('No file provided for upload.');
    }
    const ext = this.getExtension(file.originalname, file.mimetype);
    const key = `${ORGANIZATION_IMAGES_PREFIX}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
    const result = await this.storage.upload({
      key,
      buffer: file.buffer,
      contentType: file.mimetype ?? 'application/octet-stream',
    });
    const signedUrl = await this.storage.getSignedUrl(key, 3600);
    const unsignedUrl = result.url;
    return {
      message: 'Organization logo uploaded successfully',
      fileUrl: unsignedUrl,
      unsignedUrl,
      signedUrl,
    };
  }

  async upload(
    file: Express.Multer.File,
    userId?: string,
  ): Promise<{
    message: string;
    fileUrl: string;
    unsignedUrl: string;
    signedUrl: string;
  }> {
    if (!file?.buffer) {
      throw new BadRequestException('No file provided for upload.');
    }
    const ext = this.getExtension(file.originalname, file.mimetype);
    const key = userId
      ? `${PROFILE_IMAGES_PREFIX}/${userId}.${ext}`
      : `${PROFILE_IMAGES_PREFIX}/${Date.now()}-${file.originalname ?? 'file'}`;
    const result = await this.storage.upload({
      key,
      buffer: file.buffer,
      contentType: file.mimetype ?? 'application/octet-stream',
    });
    const signedUrl = await this.storage.getSignedUrl(key, 3600);
    const unsignedUrl = result.url;
    return {
      message: 'File uploaded successfully',
      fileUrl: unsignedUrl,
      unsignedUrl,
      signedUrl,
    };
  }

  /**
   * Upload an image for use within email templates.
   * Key: email_templates/{timestamp}-{random}.{ext}
   */
  async uploadEmailTemplateImage(file: Express.Multer.File): Promise<{
    message: string;
    fileUrl: string;
    unsignedUrl: string;
    signedUrl: string;
  }> {
    if (!file?.buffer) {
      throw new BadRequestException('No file provided for upload.');
    }
    const ext = this.getExtension(file.originalname, file.mimetype);
    const key = `email_templates/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
    const result = await this.storage.upload({
      key,
      buffer: file.buffer,
      contentType: file.mimetype ?? 'application/octet-stream',
    });
    const signedUrl = await this.storage.getSignedUrl(key, 3600);
    const unsignedUrl = result.url;
    return {
      message: 'Email template image uploaded successfully',
      fileUrl: unsignedUrl,
      unsignedUrl,
      signedUrl,
    };
  }

  /**
   * Upload payment proof document (e.g. PDF, image) for billing.
   * Key: payment_proofs/{orgId}/{timestamp}-{sanitizedFileName}
   * Org-scoped: each proof is stored under the organization ID for traceability.
   */
  async uploadPaymentProof(
    file: Express.Multer.File,
    organizationId: string,
  ): Promise<{
    message: string;
    fileUrl: string;
    unsignedUrl: string;
    signedUrl: string;
  }> {
    if (!file?.buffer) {
      throw new BadRequestException('No file provided for upload.');
    }
    const baseName = file.originalname?.trim() || 'document';
    const sanitized =
      baseName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '.') || 'document';
    const key = `${PAYMENT_PROOFS_PREFIX}/${organizationId}/${Date.now()}-${sanitized}`;
    const result = await this.storage.upload({
      key,
      buffer: file.buffer,
      contentType: file.mimetype ?? 'application/octet-stream',
    });
    const signedUrl = await this.storage.getSignedUrl(key, 3600);
    const unsignedUrl = result.url;
    return {
      message: 'Payment proof uploaded successfully',
      fileUrl: unsignedUrl,
      unsignedUrl,
      signedUrl,
    };
  }

  /**
   * Upload a file under the Documents prefix so it appears in Quick Links (GET /v2/files/documents).
   * Key: Documents/{orgId|global}/{timestamp}-{sanitizedFileName}
   * SuperAdmin (orgId null): Documents/global/...
   * Admin/org users: Documents/{organizationId}/...
   */
  async uploadQuickLinkDocument(
    file: Express.Multer.File,
    user: FileListUserContext,
  ): Promise<{ message: string; fileUrl: string; key: string }> {
    if (!file?.buffer) {
      throw new BadRequestException('No file provided for upload.');
    }
    const orgId = user.organizationId?.trim();
    const subPath = orgId || DOCUMENTS_GLOBAL_SUBPATH;
    const baseName = file.originalname?.trim() || 'document';
    const sanitized =
      baseName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '.') || 'document';
    const key = `${DOCUMENTS_PREFIX}/${subPath}/${Date.now()}-${sanitized}`;
    const result = await this.storage.upload({
      key,
      buffer: file.buffer,
      contentType: file.mimetype ?? 'application/octet-stream',
    });
    return {
      message: 'File uploaded successfully. It will appear in Quick Links.',
      fileUrl: result.url,
      key,
    };
  }

  private getExtension(originalname?: string, mimetype?: string): string {
    if (originalname?.includes('.')) {
      return (
        originalname
          .split('.')
          .pop()!
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '') || 'jpg'
      );
    }
    const mimeToExt: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/gif': 'gif',
      'image/webp': 'webp',
      'application/pdf': 'pdf',
    };
    return (mimetype && mimeToExt[mimetype]) || 'jpg';
  }

  /**
   * Download a file. For Documents/* keys, access is scoped by organization:
   * SuperAdmin: any Documents/* key; Admin/org: only Documents/{orgId}/*
   */
  async download(key: string, user?: FileListUserContext): Promise<Buffer> {
    const sanitized = key.trim();
    if (!sanitized) {
      throw new BadRequestException('fileName cannot be empty');
    }
    if (sanitized.includes('..') || sanitized.startsWith('/')) {
      throw new BadRequestException('Invalid fileName');
    }
    if (user && sanitized.startsWith(DOCUMENTS_PREFIX + '/')) {
      this.assertCanAccessDocumentKey(sanitized, user);
    }
    if (user && sanitized.startsWith(PAYMENT_PROOFS_PREFIX + '/')) {
      this.assertCanAccessPaymentProofKey(sanitized, user);
    }
    try {
      return await this.storage.download(sanitized);
    } catch (err) {
      if ((err as Error & { code?: number }).code === 404) {
        throw new NotFoundException(`File "${sanitized}" not found`);
      }
      throw err;
    }
  }

  /**
   * SuperAdmin: access any payment_proofs/* key.
   * Admin/org: only payment_proofs/{organizationId}/*
   */
  private assertCanAccessPaymentProofKey(key: string, user: FileListUserContext): void {
    const orgId = user.organizationId?.trim();
    const isSuperAdmin = !orgId || user.role === UserRole.SUPER_ADMIN;
    if (isSuperAdmin) return;
    if (!orgId) {
      throw new ForbiddenException('Organization context required to access payment proofs.');
    }
    const segments = key.split('/').filter(Boolean);
    if (segments.length < 2) return;
    const keyOrgId = segments[1];
    if (keyOrgId !== orgId) {
      throw new ForbiddenException('You do not have access to this payment proof.');
    }
  }

  /**
   * SuperAdmin: access any Documents/* key.
   * Admin/org: only Documents/{organizationId}/* or Documents/global/*
   */
  private assertCanAccessDocumentKey(key: string, user: FileListUserContext): void {
    const orgId = user.organizationId?.trim();
    const isSuperAdmin = !orgId || user.role === UserRole.SUPER_ADMIN;
    if (isSuperAdmin) return;
    const segments = key.split('/').filter(Boolean);
    if (segments.length < 2) return;
    const subPath = segments[1];
    const allowed = subPath === orgId || subPath === DOCUMENTS_GLOBAL_SUBPATH;
    if (!allowed) {
      throw new ForbiddenException('You do not have access to this document.');
    }
  }

  /**
   * List documents for Quick Links. SuperAdmin: all under Documents/.
   * Admin/org: only Documents/{organizationId}/ and Documents/global/.
   */
  async listDocuments(
    user: FileListUserContext,
    prefix?: string,
  ): Promise<{ success: boolean; count: number; data: string[] }> {
    const orgId = user.organizationId?.trim();
    const isSuperAdmin = !orgId || user.role === UserRole.SUPER_ADMIN;

    let resolvedPrefix: string;
    if (isSuperAdmin && prefix?.trim()) {
      const raw = prefix.trim();
      const allowed = ALLOWED_LIST_PREFIXES.some((p) => raw === p || raw.startsWith(p + '/'));
      resolvedPrefix = allowed ? raw : DOCUMENTS_PREFIX;
    } else if (isSuperAdmin) {
      resolvedPrefix = DOCUMENTS_PREFIX;
    } else {
      if (!orgId) return { success: true, count: 0, data: [] };
      resolvedPrefix = `${DOCUMENTS_PREFIX}/${orgId}`;
    }

    const keys = await this.storage.listKeys(resolvedPrefix);

    if (isSuperAdmin) {
      return { success: true, count: keys.length, data: keys };
    }

    const globalPrefix = `${DOCUMENTS_PREFIX}/${DOCUMENTS_GLOBAL_SUBPATH}`;
    const globalKeys = await this.storage.listKeys(globalPrefix);
    const combined = [...keys, ...globalKeys];
    return { success: true, count: combined.length, data: combined };
  }

  /** Returns a pre-signed URL for the given storage key (e.g. profile_images/userId.png). */
  async getSignedUrl(key: string, expiresInSeconds = 3600): Promise<string> {
    const sanitized = key.trim();
    if (!sanitized || sanitized.includes('..') || sanitized.startsWith('/')) {
      throw new BadRequestException('Invalid key');
    }
    return this.storage.getSignedUrl(sanitized, expiresInSeconds);
  }

  /**
   * If the given URL is a profile image URL from our storage (S3 or GCS), returns a pre-signed URL.
   * Otherwise returns null (caller should use the original URL as-is).
   */
  async getSignedUrlForProfileUrl(storedUrl: string | null | undefined): Promise<string | null> {
    if (!storedUrl || typeof storedUrl !== 'string') return null;
    const key = this.parseStorageKeyFromUrl(storedUrl.trim());
    if (!key) return null;
    try {
      return await this.storage.getSignedUrl(key, 3600);
    } catch {
      return null;
    }
  }

  /**
   * Parse storage object key from our S3 or GCS URL.
   * S3: https://bucket.s3.region.amazonaws.com/profile_images/xxx.png -> profile_images/xxx.png
   * GCS: https://storage.googleapis.com/bucket/profile_images/xxx.png -> profile_images/xxx.png
   */
  private parseStorageKeyFromUrl(url: string): string | null {
    try {
      const u = new URL(url);
      const pathname = u.pathname.replace(/^\/+/, '');
      if (!pathname) return null;
      if (u.hostname.includes('amazonaws.com') && u.pathname) {
        return pathname;
      }
      if (u.hostname === 'storage.googleapis.com' && u.pathname) {
        const parts = pathname.split('/').filter(Boolean);
        if (parts.length >= 2) return parts.slice(1).join('/');
        return pathname;
      }
      return null;
    } catch {
      return null;
    }
  }
}
