import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { GroupsRepository } from './groups.repository.js';
import { CreateGroupDto } from './dto/create-group.dto.js';
import { UpdateGroupDto } from './dto/update-group.dto.js';
import { RealtimeService } from '../realtime/realtime.service.js';

@Injectable()
export class GroupsService {
  constructor(
    private readonly groupsRepository: GroupsRepository,
    @Optional() private readonly realtimeService?: RealtimeService,
  ) {}

  /** Every group has a chat channel, so its members' chat lists must reload. */
  private refreshInboxes(members: Array<{ id: string }>): void {
    this.realtimeService?.emitChatEvent(new Set(members.map((m) => m.id)), {
      type: 'chat.inbox.changed',
    });
  }

  /**
   * Deduplicates member IDs and verifies every user belongs to the target project.
   */
  private async validateMemberIds(
    projectId: string,
    memberIds: string[],
  ): Promise<string[]> {
    const uniqueIds = [...new Set(memberIds)];
    if (uniqueIds.length === 0) {
      return [];
    }

    const validUserIds = await this.groupsRepository.findProjectMemberUserIds(
      projectId,
      uniqueIds,
    );

    if (validUserIds.length !== uniqueIds.length) {
      throw new BadRequestException(
        'All group members must belong to this project',
      );
    }

    return uniqueIds;
  }

  /**
   * Lists all member groups inside a project ordered alphabetically.
   */
  async findAllByProject(projectId: string) {
    return this.groupsRepository.findAllByProject(projectId);
  }

  /**
   * Creates a new project member group.
   */
  async create(projectId: string, dto: CreateGroupDto, actorId?: string) {
    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException('Group name cannot be empty');
    }

    const existing =
      await this.groupsRepository.findByProjectAndNameInsensitive(
        projectId,
        name,
      );

    if (existing) {
      throw new ConflictException(
        'A group with this name already exists in the project',
      );
    }

    const memberIds = await this.validateMemberIds(
      projectId,
      dto.memberIds ?? [],
    );

    const group = await this.groupsRepository.create({
      projectId,
      name,
      memberIds,
    });

    this.realtimeService?.emitProjectEvent(projectId, {
      type: 'group.changed',
      actorId,
      payload: { action: 'created', group },
    });
    this.refreshInboxes(group.members);

    return group;
  }

  /**
   * Updates an existing project member group's name and/or member list.
   */
  async update(
    projectId: string,
    groupId: string,
    dto: UpdateGroupDto,
    actorId?: string,
  ) {
    const existing = await this.groupsRepository.findById(groupId);
    if (!existing || existing.projectId !== projectId) {
      throw new NotFoundException('Group not found in this project');
    }

    let trimmedName: string | undefined;
    if (dto.name !== undefined) {
      trimmedName = dto.name.trim();
      if (!trimmedName) {
        throw new BadRequestException('Group name cannot be empty');
      }

      const duplicate =
        await this.groupsRepository.findByProjectAndNameInsensitive(
          projectId,
          trimmedName,
        );
      if (duplicate && duplicate.id !== groupId) {
        throw new ConflictException(
          'A group with this name already exists in the project',
        );
      }
    }

    const memberIds =
      dto.memberIds !== undefined
        ? await this.validateMemberIds(projectId, dto.memberIds)
        : undefined;

    const group = await this.groupsRepository.update(groupId, {
      name: trimmedName,
      memberIds,
    });

    this.realtimeService?.emitProjectEvent(projectId, {
      type: 'group.changed',
      actorId,
      payload: { action: 'updated', group },
    });
    // Includes people just removed, so the channel disappears for them too
    this.refreshInboxes([...existing.members, ...group.members]);

    return group;
  }

  /**
   * Deletes a member group from the project.
   */
  async delete(projectId: string, groupId: string, actorId?: string) {
    const existing = await this.groupsRepository.findById(groupId);
    if (!existing || existing.projectId !== projectId) {
      throw new NotFoundException('Group not found in this project');
    }

    await this.groupsRepository.delete(groupId);

    this.realtimeService?.emitProjectEvent(projectId, {
      type: 'group.changed',
      actorId,
      payload: { action: 'deleted', groupId },
    });
    this.refreshInboxes(existing.members);

    return { message: 'Group deleted successfully' };
  }
}
