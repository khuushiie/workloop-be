import {
  Injectable,
  InternalServerErrorException,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Storage, Bucket } from "@google-cloud/storage";

@Injectable()
export class FileService {
  private readonly storage: Storage;
  private readonly bucket: Bucket;
  private readonly folderPath = "profile_images";
  private readonly documentPath = "Documents";

  constructor(private readonly configService: ConfigService) {
    this.storage = new Storage({
      projectId: this.configService.get<string>("GCS_PROJECT_ID"),
      keyFilename: this.configService.get<string>("GCS_KEYFILE_PATH"),
    });

    this.bucket = this.storage.bucket(
      this.configService.get<string>("GCS_BUCKET_NAME"),
    );
  }

  /**
   * Uploads a file to GCS and returns the public URL.
   * @param file The file to upload, from Express.Multer.File
   * @returns A Promise resolving to the public URL of the uploaded file.
   */
  async uploadProfilePicture(
    file: Express.Multer.File,
  ): Promise<{ message: string; fileUrl: string }> {
    if (!file) {
      throw new InternalServerErrorException("No file provided for upload.");
    }

    const fileName = `${this.folderPath}/${Date.now()}-${file.originalname}`;
    const blob = this.bucket.file(fileName);

    return new Promise((resolve, reject) => {
      const blobStream = blob.createWriteStream({
        resumable: false,
        contentType: file.mimetype,
      });

      blobStream.on("error", (err) => {
        reject(
          new InternalServerErrorException(
            `Could not upload file: ${err.message}`,
          ),
        );
      });

      blobStream.on("finish", async () => {
        try {
          const publicUrl = `https://storage.googleapis.com/${this.bucket.name}/${blob.name}`;
          resolve({
            message: "File uploaded successfully",
            fileUrl: publicUrl,
          });
        } catch (err) {
          reject(
            new InternalServerErrorException(
              `Failed to process file after upload: ${err.message}`, // Updated error
            ),
          );
        }
      });

      blobStream.end(file.buffer);
    });
  }

  /**
   * Downloads a document from GCS and returns it as a Buffer.
   * @param fileName The name/path of the file in GCS bucket
   * @returns A Promise resolving to the file content as a Buffer
   * @throws Error if the file doesn't exist or download fails
   */
  async downloadDocument(fileName: string): Promise<Buffer> {
    try {
      const file = this.bucket.file(fileName);

      // Check if file exists
      const [exists] = await file.exists();
      if (!exists) {
        const error = new Error(`File "${fileName}" not found`);
        (error as any).code = 404;
        throw error;
      }

      const [data] = await file.download();
      return data;
    } catch (err) {
      if (err.code === 404) {
        throw err;
      }
      throw new InternalServerErrorException(
        `Failed to download file "${fileName}": ${err.message}`,
      );
    }
  }

  /**
   * Gets all documents from GCS bucket for documents.
   * @returns A Promise resolving to an array of document names.
   */
  async getDocuments(): Promise<string[]> {
    try {
      const [files] = await this.bucket.getFiles({
        prefix: this.documentPath,
      });
      return files.map((file) => file.name);
    } catch (err) {
      if (err.code === 404) {
        throw err;
      }
      throw new InternalServerErrorException(
        `Failed to get documents: ${err.message}`,
      );
    }
  }
}
