import { ConfigService } from '@nestjs/config';
import type { IStorageProvider } from './interfaces/storage-provider.interface';
import { GcsStorageProvider } from './providers/gcs-storage.provider';
import { S3StorageProvider } from './providers/s3-storage.provider';

const STORAGE_PROVIDER_VALUES = ['gcs', 's3'] as const;
type StorageProviderType = (typeof STORAGE_PROVIDER_VALUES)[number];

function isStorageProvider(value: string): value is StorageProviderType {
  return STORAGE_PROVIDER_VALUES.includes(value as StorageProviderType);
}

export function createStorageProvider(config: ConfigService): IStorageProvider {
  const provider = (config.get<string>('STORAGE_PROVIDER') ?? 'gcs').toLowerCase();
  if (!isStorageProvider(provider)) {
    throw new Error(
      `Invalid STORAGE_PROVIDER "${provider}". Must be one of: ${STORAGE_PROVIDER_VALUES.join(', ')}`,
    );
  }

  if (provider === 'gcs') {
    const projectId = config.get<string>('GCS_PROJECT_ID');
    const bucketName = config.get<string>('GCS_BUCKET_NAME');
    if (!projectId || !bucketName) {
      throw new Error(
        'GCS storage requires GCS_PROJECT_ID and GCS_BUCKET_NAME. GCS_KEYFILE_PATH is optional for default credentials.',
      );
    }
    return new GcsStorageProvider(config);
  }

  if (provider === 's3') {
    const region = config.get<string>('AWS_REGION');
    const bucket = config.get<string>('AWS_S3_BUCKET');
    if (!region || !bucket) {
      throw new Error('S3 storage requires AWS_REGION and AWS_S3_BUCKET environment variables.');
    }
    return new S3StorageProvider(config);
  }

  throw new Error(`Unsupported storage provider: ${provider}`);
}
