import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/**
 * File types that browsers can safely render inline (images + PDFs).
 * All other file types use `attachment` so the browser downloads them instead.
 */
const INLINE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

const DEFAULT_UPLOAD_TTL_SECONDS = 300; // 5 minutes
const DEFAULT_DOWNLOAD_TTL_SECONDS = 900; // 15 minutes

export interface StoredObjectMetadata {
  size: number;
  contentType: string;
}

export interface PresignedUploadResult {
  uploadUrl: string;
  storageKey: string;
}

/**
 * Manages S3-compatible object storage (MinIO / pgsty/silo locally, AWS S3 / R2 in production).
 * Files are uploaded and downloaded directly between the browser and S3 using short-lived
 * presigned URLs so the bucket stays private and large files never pass through the API server.
 */
@Injectable()
export class StorageService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StorageService.name);

  private readonly bucket: string;
  private readonly region: string;
  private readonly endpoint?: string;
  private readonly accessKeyId: string;
  private readonly secretAccessKey: string;
  private readonly forcePathStyle: boolean;

  private readonly client: S3Client | null;
  private bucketEnsured = false;

  constructor() {
    this.bucket = process.env.S3_BUCKET?.trim() ?? '';
    this.region = process.env.S3_REGION?.trim() || 'us-east-1';
    this.endpoint = process.env.S3_ENDPOINT?.trim() || undefined;
    this.accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim() ?? '';
    this.secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim() ?? '';

    // Path-style URLs (`http://host:9000/bucket/key`) are required by local MinIO/Silo.
    this.forcePathStyle = process.env.S3_FORCE_PATH_STYLE === 'true';

    // Only instantiate the S3Client when credentials are present so tests/environments
    // without S3 configured can still boot cleanly.
    this.client = this.isConfigured()
      ? new S3Client({
          region: this.region,
          ...(this.endpoint ? { endpoint: this.endpoint } : {}),
          forcePathStyle: this.forcePathStyle,
          credentials: {
            accessKeyId: this.accessKeyId,
            secretAccessKey: this.secretAccessKey,
          },
        })
      : null;
  }

  // =========================================================================
  // Lifecycle & Configuration
  // =========================================================================

  /**
   * Returns true when the minimum required S3 environment variables are set.
   */
  isConfigured(): boolean {
    return Boolean(this.bucket && this.accessKeyId && this.secretAccessKey);
  }

  /**
   * Best-effort bucket check on startup so local MinIO/Silo works without manual setup.
   */
  async onModuleInit(): Promise<void> {
    if (!this.isConfigured()) {
      return;
    }
    await this.ensureBucketExists();
  }

  /**
   * Closes underlying HTTP sockets on shutdown so tests and workers exit cleanly.
   */
  onModuleDestroy(): void {
    this.client?.destroy();
  }

  // =========================================================================
  // Presigned URLs (Direct Browser <-> S3)
  // =========================================================================

  /**
   * Generates a short-lived PUT URL allowing the browser to upload a file directly to S3.
   */
  async createPresignedUploadUrl(params: {
    key: string;
    contentType: string;
    expiresInSeconds?: number;
  }): Promise<PresignedUploadResult> {
    if (!this.client || !this.isConfigured()) {
      throw new ServiceUnavailableException('S3 storage is not configured');
    }

    await this.ensureBucketExists();

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: params.key,
      ContentType: params.contentType,
    });

    const uploadUrl = await getSignedUrl(this.client, command, {
      expiresIn: params.expiresInSeconds ?? DEFAULT_UPLOAD_TTL_SECONDS,
    });

    return {
      uploadUrl,
      storageKey: params.key,
    };
  }

  /**
   * Generates a short-lived GET URL for viewing an image/PDF inline or downloading a file.
   * Returns `null` if S3 is not configured.
   */
  async createPresignedDownloadUrl(
    key: string,
    fileName: string,
    mimeType: string,
    expiresInSeconds = DEFAULT_DOWNLOAD_TTL_SECONDS,
  ): Promise<string | null> {
    if (!this.client || !this.isConfigured()) {
      return null;
    }

    const disposition = INLINE_MIME_TYPES.has(mimeType)
      ? 'inline'
      : 'attachment';
    const safeFileName = fileName.replace(/["\\\r\n]/g, '_');

    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentDisposition: `${disposition}; filename="${safeFileName}"`,
      ResponseContentType: mimeType,
    });

    return getSignedUrl(this.client, command, {
      expiresIn: expiresInSeconds,
    });
  }

  // =========================================================================
  // Small Objects Through The API
  // =========================================================================

  async putObject(key: string, body: Buffer, contentType: string): Promise<void> {
    if (!this.client || !this.isConfigured()) {
      throw new ServiceUnavailableException('S3 storage is not configured');
    }
    await this.ensureBucketExists();
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  /** Returns the whole object, or `null` if it does not exist. */
  async getObject(key: string): Promise<Buffer | null> {
    if (!this.client || !this.isConfigured()) {
      return null;
    }
    try {
      const object = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return object.Body
        ? Buffer.from(await object.Body.transformToByteArray())
        : null;
    } catch (error: unknown) {
      if (this.isNotFoundError(error)) {
        return null;
      }
      throw error;
    }
  }

  // =========================================================================
  // Object Verification & Cleanup
  // =========================================================================

  /**
   * Reads the real size and content type of a stored object, or `null` if it does not exist.
   * Used before saving a comment attachment, because client-declared values cannot be trusted.
   */
  async getObjectMetadata(key: string): Promise<StoredObjectMetadata | null> {
    if (!this.client || !this.isConfigured()) {
      return null;
    }

    try {
      const head = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      return {
        size: head.ContentLength ?? 0,
        // Drop parameters such as "; charset=utf-8"
        contentType: (head.ContentType ?? '').split(';')[0].trim().toLowerCase(),
      };
    } catch (error: unknown) {
      if (this.isNotFoundError(error)) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Best-effort delete from S3 when a comment is removed (never blocks DB cleanup).
   */
  async deleteObject(key: string): Promise<void> {
    if (!this.client || !this.isConfigured()) {
      return;
    }

    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
    } catch (error: unknown) {
      this.logger.warn(
        `Failed to delete S3 object "${key}": ${this.formatError(error)}`,
      );
    }
  }

  // =========================================================================
  // Internal Helpers
  // =========================================================================

  private async ensureBucketExists(): Promise<void> {
    if (!this.client || this.bucketEnsured) {
      return;
    }

    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      this.bucketEnsured = true;
    } catch (error: unknown) {
      if (this.isNotFoundError(error)) {
        try {
          await this.client.send(
            new CreateBucketCommand({ Bucket: this.bucket }),
          );
          this.bucketEnsured = true;
          this.logger.log(`Created S3 bucket "${this.bucket}"`);
          return;
        } catch (createError: unknown) {
          this.logger.warn(
            `Failed to create S3 bucket "${this.bucket}": ${this.formatError(createError)}`,
          );
          return;
        }
      }

      this.logger.warn(
        `S3 bucket check failed for "${this.bucket}": ${this.formatError(error)}`,
      );
    }
  }

  private isNotFoundError(error: unknown): boolean {
    if (!error || typeof error !== 'object') {
      return false;
    }
    const err = error as {
      name?: string;
      $metadata?: { httpStatusCode?: number };
    };
    return (
      err.name === 'NotFound' ||
      err.name === 'NoSuchBucket' ||
      err.name === 'NoSuchKey' ||
      err.$metadata?.httpStatusCode === 404
    );
  }

  private formatError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
