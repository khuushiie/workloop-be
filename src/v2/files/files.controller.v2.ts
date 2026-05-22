import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpException,
  InternalServerErrorException,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiProduces,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Response } from 'express';
import { IAuthenticatedRequest, JwtAuthGuardV2 } from '../common';
import { PermissionCodeV2 } from '../common/constants';
import { RequirePermissionV2 } from '../rbac/decorators/require-permission.decorator.v2';
import { PermissionGuardV2 } from '../rbac/guards/permission.guard.v2';
import {
  DownloadRequestDtoV2,
  FileListResponseDtoV2,
  UploadQuickLinkResponseDtoV2,
  UploadResponseDtoV2,
} from './dto';
import { FilesServiceV2 } from './files.service.v2';

@ApiTags('Files V2')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuardV2)
@Controller('v2/files')
export class FilesControllerV2 {
  constructor(private readonly filesService: FilesServiceV2) {}

  @Post('upload/organization-logo')
  @UseInterceptors(FileInterceptor('logo'))
  @ApiOperation({
    summary: 'Upload organization logo',
    description:
      'Upload organization logo/image for onboarding. Returns the storage URL to save in the organization record. Multipart field: logo.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        logo: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Logo uploaded; use fileUrl in create/update organization',
    type: UploadResponseDtoV2,
  })
  @ApiResponse({ status: 400, description: 'No file provided' })
  async uploadOrganizationLogo(
    @UploadedFile() file: Express.Multer.File,
  ): Promise<UploadResponseDtoV2> {
    if (!file) {
      throw new BadRequestException('No file provided. Use multipart field "logo".');
    }
    return this.filesService.uploadOrganizationLogo(file);
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('profilePic'))
  @ApiOperation({
    summary: 'Upload a file',
    description:
      'Upload a file (e.g. profile picture). Returns the storage URL and a temporary signed URL for immediate display. Multipart field: profilePic. If userId query is provided, key is profile_images/{userId}.{ext} so re-upload overwrites.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiQuery({
    name: 'userId',
    required: false,
    description:
      'User ID; when set, storage key is profile_images/{userId}.{ext} (overwrites on re-upload)',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        profilePic: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'File uploaded',
    type: UploadResponseDtoV2,
  })
  @ApiResponse({ status: 400, description: 'No file provided' })
  async upload(
    @UploadedFile() file: Express.Multer.File,
    @Query('userId') userId?: string,
  ): Promise<UploadResponseDtoV2> {
    if (!file) {
      throw new BadRequestException('No file provided. Use multipart field "profilePic".');
    }
    const trimmedUserId = userId?.trim();
    return this.filesService.upload(file, trimmedUserId || undefined);
  }

  @Post('upload/email-template-image')
  @UseInterceptors(FileInterceptor('image'))
  @ApiOperation({
    summary: 'Upload email template image',
    description:
      'Upload an image for use in email templates. Stored under email_templates/ prefix. Multipart field: image.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        image: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Image uploaded; use fileUrl in template HTML',
    type: UploadResponseDtoV2,
  })
  @ApiResponse({ status: 400, description: 'No file provided' })
  async uploadEmailTemplateImage(
    @UploadedFile() file: Express.Multer.File,
  ): Promise<UploadResponseDtoV2> {
    if (!file) {
      throw new BadRequestException('No file provided. Use multipart field "image".');
    }
    return this.filesService.uploadEmailTemplateImage(file);
  }

  @Post('upload/payment-proof')
  @UseGuards(PermissionGuardV2)
  @RequirePermissionV2(PermissionCodeV2.BILLING_LICENSE_MANAGE)
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({
    summary: 'Upload payment proof document (billing)',
    description:
      'Upload a payment proof (PDF/image) for billing. Stored under payment_proofs/{orgId}/. Use fileUrl in POST /billing/:id/pay. Multipart field: file. Org users use their JWT org; SuperAdmin must pass organizationId query.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiQuery({
    name: 'organizationId',
    required: false,
    description: 'Organization ID (required for SuperAdmin; org users use JWT context)',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Payment proof uploaded; use fileUrl in mark-paid API',
    type: UploadResponseDtoV2,
  })
  @ApiResponse({ status: 400, description: 'No file provided' })
  @ApiResponse({
    status: 400,
    description: 'Organization context required (SuperAdmin)',
  })
  async uploadPaymentProof(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: IAuthenticatedRequest,
    @Query('organizationId') organizationIdQuery?: string,
  ): Promise<UploadResponseDtoV2> {
    if (!file) {
      throw new BadRequestException('No file provided. Use multipart field "file".');
    }
    const orgId = this.resolveOrganizationId(req, organizationIdQuery);
    return this.filesService.uploadPaymentProof(file, orgId);
  }

  @Post('upload/quick-link')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({
    summary: 'Upload file for Quick Links',
    description:
      'Upload a file to the Documents prefix. It will appear in the navbar Quick Links dropdown. Multipart field: file.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'File uploaded; will appear in Quick Links',
    type: UploadQuickLinkResponseDtoV2,
  })
  @ApiResponse({ status: 400, description: 'No file provided' })
  async uploadQuickLink(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: IAuthenticatedRequest,
  ): Promise<UploadQuickLinkResponseDtoV2> {
    if (!file) {
      throw new BadRequestException('No file provided. Use multipart field "file".');
    }
    return this.filesService.uploadQuickLinkDocument(file, req.user);
  }

  @Get('signed-url')
  @ApiOperation({
    summary: 'Get pre-signed URL for a private storage object',
    description:
      'Pass the stored profile image URL (or key) to get a temporary signed URL for display. Use when bucket is private.',
  })
  @ApiQuery({
    name: 'url',
    required: false,
    description: 'Stored object URL (e.g. profile image URL from user profile)',
  })
  @ApiQuery({
    name: 'key',
    required: false,
    description: 'Storage key (e.g. profile_images/userId.png). Use when url is not provided.',
  })
  @ApiResponse({ status: 200, description: 'Returns { url: string }' })
  @ApiResponse({ status: 400, description: 'Missing url or key' })
  async getSignedUrl(
    @Query('url') url?: string,
    @Query('key') key?: string,
  ): Promise<{ url: string }> {
    if (key?.trim()) {
      const signed = await this.filesService.getSignedUrl(key.trim());
      return { url: signed };
    }
    if (url?.trim()) {
      const signed = await this.filesService.getSignedUrlForProfileUrl(url.trim());
      if (!signed)
        throw new BadRequestException('Could not generate signed URL for the given url.');
      return { url: signed };
    }
    throw new BadRequestException('Provide query parameter url or key.');
  }

  @Post('download')
  @ApiOperation({
    summary: 'Download a file by path',
    description:
      'Returns the file content as a stream. fileName is the storage key (e.g. Documents/doc.pdf). Access: SuperAdmin sees all; Admin/org users only their org documents.',
  })
  @ApiBody({ type: DownloadRequestDtoV2 })
  @ApiProduces('application/octet-stream')
  @ApiResponse({ status: 200, description: 'File content' })
  @ApiResponse({ status: 400, description: 'Invalid fileName' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'File not found' })
  async download(
    @Body() body: DownloadRequestDtoV2,
    @Req() req: IAuthenticatedRequest,
    @Res() res: Response,
  ): Promise<void> {
    const fileName = body.fileName?.trim();
    if (!fileName) {
      throw new BadRequestException('fileName is required in request body');
    }
    try {
      const buffer = await this.filesService.download(fileName, req.user);
      const fileExtension = fileName.split('.').pop()?.toLowerCase() ?? '';
      const contentType = this.getContentType(fileExtension);
      const fileNameOnly = fileName.split('/').pop() ?? fileName;
      const sanitized = this.sanitizeFileName(fileNameOnly);

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', buffer.length.toString());
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${sanitized}"; filename*=UTF-8''${encodeURIComponent(sanitized)}`,
      );
      res.send(buffer);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw new InternalServerErrorException(
        `Failed to download file: ${(err as Error)?.message ?? 'Unknown error'}`,
      );
    }
  }

  @Get('documents')
  @ApiOperation({
    summary: 'List document keys',
    description:
      'Returns document keys for Quick Links. SuperAdmin sees all documents; Admin/org users see only their organization documents. Storage: S3 or GCS per STORAGE_PROVIDER.',
  })
  @ApiQuery({
    name: 'prefix',
    required: false,
    description: 'Optional override prefix (SuperAdmin only). Default derived from user context.',
  })
  @ApiResponse({ status: 200, type: FileListResponseDtoV2 })
  async listDocuments(
    @Req() req: IAuthenticatedRequest,
    @Query('prefix') prefix?: string,
  ): Promise<FileListResponseDtoV2> {
    try {
      return await this.filesService.listDocuments(req.user, prefix);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw new InternalServerErrorException(
        `Failed to retrieve documents: ${(err as Error)?.message ?? 'Unknown error'}`,
      );
    }
  }

  private sanitizeFileName(fileName: string): string {
    let sanitized = fileName.replace(/[\x00-\x1F\x7F]/g, '');
    sanitized = sanitized.replace(/[<>:"|?*\\]/g, '_');
    if (sanitized.length > 255) {
      const ext = sanitized.split('.').pop();
      const nameWithoutExt = sanitized.substring(0, sanitized.lastIndexOf('.'));
      sanitized = nameWithoutExt.substring(0, 255 - (ext?.length ?? 0) - 1) + '.' + (ext ?? '');
    }
    return sanitized || 'download';
  }

  private resolveOrganizationId(req: IAuthenticatedRequest, organizationIdQuery?: string): string {
    const userOrgId = req.user?.organizationId;
    if (userOrgId) return userOrgId;
    if (organizationIdQuery?.trim()) return organizationIdQuery.trim();
    throw new BadRequestException(
      'Organization context required. Provide organizationId for SuperAdmin.',
    );
  }

  private getContentType(extension?: string): string {
    const map: Record<string, string> = {
      pdf: 'application/pdf',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      gif: 'image/gif',
      txt: 'text/plain',
      doc: 'application/msword',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xls: 'application/vnd.ms-excel',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      csv: 'text/csv',
      zip: 'application/zip',
    };
    return map[extension ?? ''] ?? 'application/octet-stream';
  }
}
