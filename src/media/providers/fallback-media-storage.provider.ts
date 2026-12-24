import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  DownloadResult,
  MediaStorageProvider,
  StoredObjectUrl,
  UploadResult,
} from './media-storage.interface';
import { LocalMediaStorageProvider } from './local-media-storage.provider';
import { S3MediaStorageProvider } from './s3-media-storage.provider';

/**
 * Production keeps S3 as the primary store. When the bucket rejects the
 * signature, the file is written on the API disk and served by /media/file.
 */
@Injectable()
export class FallbackMediaStorageProvider implements MediaStorageProvider {
  private readonly logger = new Logger(FallbackMediaStorageProvider.name);

  constructor(
    private readonly primary: S3MediaStorageProvider,
    private readonly local: LocalMediaStorageProvider,
  ) {}

  async uploadFile(
    file: Express.Multer.File,
    folder?: string,
  ): Promise<UploadResult> {
    try {
      return await this.primary.uploadFile(file, folder);
    } catch (error) {
      const name = error instanceof Error ? error.name : 'Error';
      this.logger.warn(
        `S3 upload failed (${name}); storing the file on local disk`,
      );
      return this.local.uploadFile(file, folder);
    }
  }

  async getFile(key: string): Promise<DownloadResult> {
    try {
      return await this.local.getFile(key);
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
    }
    return this.primary.getFile(key);
  }

  async deleteFile(url: string): Promise<void> {
    await this.local.deleteFile(url);
    await this.primary.deleteFile(url);
  }

  async deleteByKey(key: string): Promise<void> {
    await this.local.deleteByKey(key);
    await this.primary.deleteByKey(key);
  }

  async resolveReadUrl(key: string): Promise<StoredObjectUrl> {
    try {
      await this.local.getFile(key);
      return this.local.resolveReadUrl(key);
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
    }
    return this.primary.resolveReadUrl(key);
  }
}
