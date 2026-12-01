import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ServiceUnavailableException } from '@nestjs/common';

const sendMock = vi.fn();
const destroyMock = vi.fn();
const getSignedUrlMock = vi.fn();

vi.mock('@aws-sdk/client-s3', () => {
  return {
    S3Client: vi.fn(function MockS3Client() {
      return {
        send: sendMock,
        destroy: destroyMock,
      };
    }),
    HeadBucketCommand: vi.fn(function MockHeadBucket(input: unknown) {
      return { type: 'HeadBucket', input };
    }),
    CreateBucketCommand: vi.fn(function MockCreateBucket(input: unknown) {
      return { type: 'CreateBucket', input };
    }),
    PutObjectCommand: vi.fn(function MockPutObject(input: unknown) {
      return { type: 'PutObject', input };
    }),
    GetObjectCommand: vi.fn(function MockGetObject(input: unknown) {
      return { type: 'GetObject', input };
    }),
    HeadObjectCommand: vi.fn(function MockHeadObject(input: unknown) {
      return { type: 'HeadObject', input };
    }),
    DeleteObjectCommand: vi.fn(function MockDeleteObject(input: unknown) {
      return { type: 'DeleteObject', input };
    }),
  };
});

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: (...args: unknown[]) => getSignedUrlMock(...args),
}));

import { StorageService } from './storage.service.js';

describe('StorageService', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.S3_BUCKET;
    delete process.env.S3_REGION;
    delete process.env.S3_ENDPOINT;
    delete process.env.S3_ACCESS_KEY_ID;
    delete process.env.S3_SECRET_ACCESS_KEY;
    delete process.env.S3_FORCE_PATH_STYLE;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  function setConfiguredEnv() {
    process.env.S3_BUCKET = 'test-bucket';
    process.env.S3_REGION = 'us-east-1';
    process.env.S3_ENDPOINT = 'http://localhost:9000';
    process.env.S3_ACCESS_KEY_ID = 'minioadmin';
    process.env.S3_SECRET_ACCESS_KEY = 'minioadmin';
    process.env.S3_FORCE_PATH_STYLE = 'true';
  }

  it('reports not configured when required S3 env vars are missing', async () => {
    const service = new StorageService();
    expect(service.isConfigured()).toBe(false);

    await expect(
      service.createPresignedUploadUrl({
        key: 'projects/p1/tasks/t1/comments/a.png',
        contentType: 'image/png',
      }),
    ).rejects.toThrow(ServiceUnavailableException);

    expect(
      await service.createPresignedDownloadUrl(
        'projects/p1/tasks/t1/comments/a.png',
        'a.png',
        'image/png',
      ),
    ).toBeNull();

    expect(
      await service.getObjectMetadata('projects/p1/tasks/t1/comments/a.png'),
    ).toBeNull();

    await expect(
      service.deleteObject('projects/p1/tasks/t1/comments/a.png'),
    ).resolves.toBeUndefined();
  });

  it('creates bucket onModuleInit if HeadBucket returns 404 and never crashes on connection errors', async () => {
    setConfiguredEnv();
    const service = new StorageService();
    expect(service.isConfigured()).toBe(true);

    sendMock
      .mockRejectedValueOnce({
        name: 'NotFound',
        $metadata: { httpStatusCode: 404 },
      })
      .mockResolvedValueOnce({});

    await expect(service.onModuleInit()).resolves.toBeUndefined();
    expect(sendMock).toHaveBeenCalledTimes(2);

    const service2 = new StorageService();
    sendMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(service2.onModuleInit()).resolves.toBeUndefined();
  });

  it('creates presigned upload and download URLs with appropriate Content-Disposition', async () => {
    setConfiguredEnv();
    const service = new StorageService();

    sendMock.mockResolvedValue({});
    getSignedUrlMock.mockResolvedValueOnce('https://s3.local/upload-url');

    const upload = await service.createPresignedUploadUrl({
      key: 'projects/p1/tasks/t1/comments/uuid-photo.png',
      contentType: 'image/png',
    });

    expect(upload).toEqual({
      uploadUrl: 'https://s3.local/upload-url',
      storageKey: 'projects/p1/tasks/t1/comments/uuid-photo.png',
    });

    getSignedUrlMock.mockResolvedValueOnce('https://s3.local/inline-url');
    const inlineUrl = await service.createPresignedDownloadUrl(
      'projects/p1/tasks/t1/comments/uuid-photo.png',
      'photo.png',
      'image/png',
    );
    expect(inlineUrl).toBe('https://s3.local/inline-url');
    expect(getSignedUrlMock).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        input: expect.objectContaining({
          ResponseContentDisposition: 'inline; filename="photo.png"',
          ResponseContentType: 'image/png',
        }),
      }),
      { expiresIn: 900 },
    );

    getSignedUrlMock.mockResolvedValueOnce('https://s3.local/attachment-url');
    const attachmentUrl = await service.createPresignedDownloadUrl(
      'projects/p1/tasks/t1/comments/uuid-archive.zip',
      'archive.zip',
      'application/zip',
    );
    expect(attachmentUrl).toBe('https://s3.local/attachment-url');
    expect(getSignedUrlMock).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        input: expect.objectContaining({
          ResponseContentDisposition: 'attachment; filename="archive.zip"',
          ResponseContentType: 'application/zip',
        }),
      }),
      { expiresIn: 900 },
    );
  });

  it('reads object metadata and ignores deleteObject errors', async () => {
    setConfiguredEnv();
    const service = new StorageService();

    sendMock.mockResolvedValueOnce({
      ContentLength: 42,
      ContentType: 'text/plain; charset=utf-8',
    });
    expect(await service.getObjectMetadata('key-1')).toEqual({
      size: 42,
      contentType: 'text/plain',
    });

    sendMock.mockRejectedValueOnce({
      name: 'NotFound',
      $metadata: { httpStatusCode: 404 },
    });
    expect(await service.getObjectMetadata('key-missing')).toBeNull();

    sendMock.mockRejectedValueOnce(new Error('S3 delete error'));
    await expect(service.deleteObject('key-1')).resolves.toBeUndefined();
  });
});
