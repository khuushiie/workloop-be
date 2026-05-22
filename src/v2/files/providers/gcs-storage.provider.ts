import { ConfigService } from '@nestjs/config';
import { Bucket, Storage } from '@google-cloud/storage';
import { InternalServerErrorException } from '@nestjs/common';
import type {
  IStorageProvider,
  IStorageUploadOptions,
} from '../interfaces/storage-provider.interface';

export class GcsStorageProvider implements IStorageProvider {
  private readonly bucket: Bucket;

  constructor(private readonly configService: ConfigService) {
    const storage = new Storage({
      projectId: this.configService.get<string>('GCS_PROJECT_ID'),
      keyFilename: this.configService.get<string>('GCS_KEYFILE_PATH'),
    });
    this.bucket = storage.bucket(this.configService.get<string>('GCS_BUCKET_NAME') ?? '');
  }

  async upload(options: IStorageUploadOptions): Promise<{ url: string }> {
    const { key, buffer, contentType } = options;
    const blob = this.bucket.file(key);

    return new Promise((resolve, reject) => {
      const blobStream = blob.createWriteStream({
        resumable: false,
        contentType,
      });

      blobStream.on('error', (err) => {
        reject(new InternalServerErrorException(`Could not upload file: ${err.message}`));
      });

      blobStream.on('finish', () => {
        const publicUrl = `https://storage.googleapis.com/${this.bucket.name}/${blob.name}`;
        resolve({ url: publicUrl });
      });

      blobStream.end(buffer);
    });
  }

  async download(key: string): Promise<Buffer> {
    const file = this.bucket.file(key);
    const [exists] = await file.exists();
    if (!exists) {
      const error = new Error(`File "${key}" not found`);
      (error as Error & { code?: number }).code = 404;
      throw error;
    }
    const [data] = await file.download();
    return data;
  }

  async listKeys(prefix: string): Promise<string[]> {
    const [files] = await this.bucket.getFiles({ prefix });
    return files.map((f) => f.name);
  }

  async getSignedUrl(key: string, expiresInSeconds = 3600): Promise<string> {
    const [url] = await this.bucket.file(key).getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: Date.now() + expiresInSeconds * 1000,
    });
    return url;
  }

  async delete(key: string): Promise<void> {
    const file = this.bucket.file(key);
    await file.delete({ ignoreNotFound: true });
  }
}
