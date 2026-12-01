import { Injectable } from '@nestjs/common';
import { RealtimeService } from '../realtime/realtime.service.js';
import { describeDevice } from './client-info.js';
import { GeoLocationService } from './geo-location.service.js';
import { SessionsRepository } from './sessions.repository.js';

@Injectable()
export class SessionsService {
  constructor(
    private readonly sessionsRepository: SessionsRepository,
    private readonly geoLocation: GeoLocationService,
    private readonly realtimeService: RealtimeService,
  ) {}

  /** Signed-in devices, the current one first and then by last use. */
  async list(userId: string, currentId: string) {
    const sessions = await this.sessionsRepository.findActive(userId);
    const devices = await Promise.all(
      sessions.map(async (session) => ({
        id: session.id,
        ...describeDevice(session.userAgent),
        ipAddress: session.ipAddress,
        location: await this.geoLocation.locate(session.ipAddress),
        createdAt: session.createdAt,
        lastUsedAt: session.lastUsedAt,
        isCurrent: session.id === currentId,
      })),
    );
    return devices.sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));
  }

  /** Ends only sessions that belong to the user, and closes their live connections. */
  async revoke(
    userId: string,
    target: { ids: string[] } | { except: string } | 'all',
  ): Promise<string[]> {
    const revokedIds = await this.sessionsRepository.deleteMany(userId, target);
    this.realtimeService.endSessions(revokedIds);
    return revokedIds;
  }
}
