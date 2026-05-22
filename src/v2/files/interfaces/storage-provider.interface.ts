export interface IStorageUploadOptions {
  key: string;
  buffer: Buffer;
  contentType: string;
}

export interface IStorageUploadResult {
  url: string;
}

export interface IStorageProvider {
  upload(options: IStorageUploadOptions): Promise<IStorageUploadResult>;
  download(key: string): Promise<Buffer>;
  listKeys(prefix: string): Promise<string[]>;
  /** Pre-signed URL for private bucket access. expiresInSeconds default 3600. */
  getSignedUrl(key: string, expiresInSeconds?: number): Promise<string>;
  /** Delete an object from storage */
  delete(key: string): Promise<void>;
}
