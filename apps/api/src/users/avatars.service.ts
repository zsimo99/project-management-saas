import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { StorageService } from '../storage/storage.service.js';
import { parseJpeg } from './jpeg.js';
import { UsersRepository } from './users.repository.js';

export const MAX_AVATAR_BYTES = 512 * 1024;
const MAX_AVATAR_PIXELS = 1024;

const storageKey = (userId: string, version: string) =>
  `avatars/${userId}/${version}`;

/**
 * Photos are small, so they pass through the API: the checked bytes are exactly the bytes
 * stored, which a direct upload cannot guarantee.
 */
@Injectable()
export class AvatarsService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly storage: StorageService,
  ) {}

  async save(userId: string, file: Buffer) {
    const image = parseJpeg(file);
    if (!image) {
      throw new BadRequestException('The photo must be a JPEG image');
    }
    if (
      image.width < 1 ||
      image.height < 1 ||
      image.width > MAX_AVATAR_PIXELS ||
      image.height > MAX_AVATAR_PIXELS
    ) {
      throw new BadRequestException(
        `The photo must be at most ${MAX_AVATAR_PIXELS} by ${MAX_AVATAR_PIXELS} pixels`,
      );
    }

    const version = randomUUID();
    await this.storage.putObject(
      storageKey(userId, version),
      image.data,
      'image/jpeg',
    );
    return this.replace(userId, version);
  }

  async remove(userId: string) {
    return this.replace(userId, null);
  }

  /** The version is a random id shown only to people who can see the user. */
  async read(userId: string, version: string): Promise<Buffer> {
    const user = await this.usersRepository.findSafeById(userId);
    const data =
      user?.avatarVersion === version
        ? await this.storage.getObject(storageKey(userId, version))
        : null;
    if (!data) {
      throw new NotFoundException('Photo not found');
    }
    return data;
  }

  private async replace(userId: string, version: string | null) {
    const previous = await this.usersRepository.findSafeById(userId);
    const user = await this.usersRepository.updateProfile(userId, {
      avatarVersion: version,
    });
    if (previous?.avatarVersion) {
      await this.storage.deleteObject(
        storageKey(userId, previous.avatarVersion),
      );
    }
    return user;
  }
}
