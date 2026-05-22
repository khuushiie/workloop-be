import {
  Controller,
  Post,
  Get,
  UploadedFile,
  UseInterceptors,
  Res,
  NotFoundException,
  BadRequestException,
  Body,
  InternalServerErrorException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Response } from "express";
import { FileService } from "./file.service";

interface Filename {
  fileName: string;
}

@Controller("file")
export class FileController {
  constructor(private readonly fileService: FileService) {}

  @Post("upload")
  @UseInterceptors(FileInterceptor("profilePic"))
  async uploadFile(@UploadedFile() file: Express.Multer.File) {
    return this.fileService.uploadProfilePicture(file);
  }

  @Post("download")
  async downloadDocument(@Body() body: Filename, @Res() res: Response) {
    // Validate request body
    if (!body || typeof body !== "object") {
      throw new BadRequestException("Invalid request body");
    }
    if (!body.fileName) {
      throw new BadRequestException("fileName is required in request body");
    }
    if (typeof body.fileName !== "string") {
      throw new BadRequestException("fileName must be a string");
    }
    const fileName = body.fileName.trim();
    if (!fileName) {
      throw new BadRequestException("fileName cannot be empty");
    }
    try {
      const fileBuffer = await this.fileService.downloadDocument(fileName);

      const fileExtension = fileName.split(".").pop()?.toLowerCase() || "";
      const contentType = this.getContentType(fileExtension);

      const fileNameOnly = fileName.split("/").pop() || fileName;
      const sanitizedFileName = this.sanitizeFileName(fileNameOnly);

      // Set response headers
      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Length", fileBuffer.length.toString());
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${sanitizedFileName}"; filename*=UTF-8''${encodeURIComponent(sanitizedFileName)}`,
      );

      // Send the file buffer
      res.send(fileBuffer);
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to download file: ${error.message || "Unknown error"}`,
      );
    }
  }

  @Get("download-options")
  async documentsListing() {
    try {
      const documents = await this.fileService.getDocuments();
      return {
        success: true,
        count: documents.length,
        data: documents,
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }
      throw new InternalServerErrorException(
        `Failed to retrieve documents: ${error.message || "Unknown error"}`,
      );
    }
  }

  /**
   * Sanitizes filename for safe use in Content-Disposition header
   * Removes or replaces potentially dangerous characters
   */
  private sanitizeFileName(fileName: string): string {
    let sanitized = fileName.replace(/[\x00-\x1F\x7F]/g, "");
    sanitized = sanitized.replace(/[<>:"|?*\\]/g, "_");
    if (sanitized.length > 255) {
      const ext = sanitized.split(".").pop();
      const nameWithoutExt = sanitized.substring(0, sanitized.lastIndexOf("."));
      sanitized = nameWithoutExt.substring(0, 255 - ext.length - 1) + "." + ext;
    }

    return sanitized || "download";
  }

  private getContentType(extension?: string): string {
    const contentTypes: Record<string, string> = {
      pdf: "application/pdf",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      gif: "image/gif",
      txt: "text/plain",
      doc: "application/msword",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      xls: "application/vnd.ms-excel",
      xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      csv: "text/csv",
      zip: "application/zip",
    };

    return contentTypes[extension || ""] || "application/octet-stream";
  }
}
