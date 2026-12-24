import { NotFoundException } from '@nestjs/common';
import { FallbackMediaStorageProvider } from './fallback-media-storage.provider';
import { LocalMediaStorageProvider } from './local-media-storage.provider';
import { S3MediaStorageProvider } from './s3-media-storage.provider';

describe('FallbackMediaStorageProvider', () => {
  const file = {
    originalname: 'avatar.jpg',
    mimetype: 'image/jpeg',
    buffer: Buffer.from('img'),
    size: 3,
  } as Express.Multer.File;

  it('stores locally when S3 rejects the upload signature', async () => {
    const primary = {
      uploadFile: jest.fn().mockRejectedValue(
        Object.assign(new Error('signature'), { name: 'SignatureDoesNotMatch' }),
      ),
    } as unknown as S3MediaStorageProvider;
    const local = {
      uploadFile: jest.fn().mockResolvedValue({
        url: 'https://core.example/uploads/avatars/a.jpg',
        filename: 'a.jpg',
        key: 'avatars/a.jpg',
        mimeType: 'image/jpeg',
        size: 3,
      }),
    } as unknown as LocalMediaStorageProvider;

    const provider = new FallbackMediaStorageProvider(primary, local);
    const result = await provider.uploadFile(file, 'avatars');

    expect(result.key).toBe('avatars/a.jpg');
    expect(local.uploadFile).toHaveBeenCalledWith(file, 'avatars');
  });

  it('reads a local fallback before asking S3', async () => {
    const localFile = {
      stream: {},
      contentType: 'image/jpeg',
      contentLength: 3,
    };
    const primary = {
      getFile: jest.fn(),
    } as unknown as S3MediaStorageProvider;
    const local = {
      getFile: jest.fn().mockResolvedValue(localFile),
    } as unknown as LocalMediaStorageProvider;

    const provider = new FallbackMediaStorageProvider(primary, local);
    await expect(provider.getFile('avatars/a.jpg')).resolves.toBe(localFile);
    expect(primary.getFile).not.toHaveBeenCalled();
  });

  it('falls through to S3 when the local file is absent', async () => {
    const remote = {
      stream: {},
      contentType: 'image/jpeg',
    };
    const primary = {
      getFile: jest.fn().mockResolvedValue(remote),
    } as unknown as S3MediaStorageProvider;
    const local = {
      getFile: jest.fn().mockRejectedValue(new NotFoundException('missing')),
    } as unknown as LocalMediaStorageProvider;

    const provider = new FallbackMediaStorageProvider(primary, local);
    await expect(provider.getFile('avatars/a.jpg')).resolves.toBe(remote);
  });
});
