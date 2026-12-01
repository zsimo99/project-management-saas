import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { GroupsService } from './groups.service.js';
import { GroupsRepository } from './groups.repository.js';
import { RealtimeService } from '../realtime/realtime.service.js';

describe('GroupsService', () => {
  let service: GroupsService;
  let findAllByProjectMock: ReturnType<typeof vi.fn>;
  let findByIdMock: ReturnType<typeof vi.fn>;
  let findByProjectAndNameInsensitiveMock: ReturnType<typeof vi.fn>;
  let findProjectMemberUserIdsMock: ReturnType<typeof vi.fn>;
  let createMock: ReturnType<typeof vi.fn>;
  let updateMock: ReturnType<typeof vi.fn>;
  let deleteMock: ReturnType<typeof vi.fn>;
  let emitProjectEventMock: ReturnType<typeof vi.fn>;
  let emitChatEventMock: ReturnType<typeof vi.fn>;

  const mockGroup = {
    id: 'group-1',
    name: 'Backend',
    projectId: 'proj-1',
    createdAt: new Date(),
    updatedAt: new Date(),
    members: [{ id: 'user-1', name: 'Alice', email: 'alice@example.com' }],
  };

  beforeEach(() => {
    findAllByProjectMock = vi.fn().mockResolvedValue([mockGroup]);
    findByIdMock = vi.fn();
    findByProjectAndNameInsensitiveMock = vi.fn().mockResolvedValue(null);
    findProjectMemberUserIdsMock = vi.fn().mockResolvedValue([]);
    createMock = vi.fn().mockResolvedValue(mockGroup);
    updateMock = vi.fn().mockResolvedValue(mockGroup);
    deleteMock = vi.fn().mockResolvedValue(mockGroup);
    emitProjectEventMock = vi.fn();
    emitChatEventMock = vi.fn();

    const groupsRepository = {
      findAllByProject: findAllByProjectMock,
      findById: findByIdMock,
      findByProjectAndNameInsensitive: findByProjectAndNameInsensitiveMock,
      findProjectMemberUserIds: findProjectMemberUserIdsMock,
      create: createMock,
      update: updateMock,
      delete: deleteMock,
    } as unknown as GroupsRepository;

    const realtimeService = {
      emitProjectEvent: emitProjectEventMock,
      emitChatEvent: emitChatEventMock,
    } as unknown as RealtimeService;

    service = new GroupsService(groupsRepository, realtimeService);
  });

  it('refreshes the chat inbox of both added and removed members', async () => {
    const user = (id: string) => ({ id, name: id, email: `${id}@example.com` });
    findByIdMock.mockResolvedValueOnce({
      ...mockGroup,
      members: [user('stays'), user('removed')],
    });
    findProjectMemberUserIdsMock.mockResolvedValueOnce(['stays', 'added']);
    updateMock.mockResolvedValueOnce({
      ...mockGroup,
      members: [user('stays'), user('added')],
    });

    await service.update('proj-1', 'group-1', {
      memberIds: ['stays', 'added'],
    });

    expect(emitChatEventMock).toHaveBeenCalledWith(
      new Set(['stays', 'removed', 'added']),
      { type: 'chat.inbox.changed' },
    );
  });

  describe('findAllByProject', () => {
    it('should list groups in project', async () => {
      const result = await service.findAllByProject('proj-1');
      expect(findAllByProjectMock).toHaveBeenCalledWith('proj-1');
      expect(result).toEqual([mockGroup]);
    });
  });

  describe('create', () => {
    it('should trim name, validate members, create group, and emit group.changed', async () => {
      findProjectMemberUserIdsMock.mockResolvedValueOnce(['user-1']);

      const result = await service.create(
        'proj-1',
        { name: '  Backend  ', memberIds: ['user-1', 'user-1'] },
        'user-1',
      );

      expect(findProjectMemberUserIdsMock).toHaveBeenCalledWith('proj-1', [
        'user-1',
      ]);
      expect(createMock).toHaveBeenCalledWith({
        projectId: 'proj-1',
        name: 'Backend',
        memberIds: ['user-1'],
      });
      expect(emitProjectEventMock).toHaveBeenCalledWith(
        'proj-1',
        expect.objectContaining({
          type: 'group.changed',
          actorId: 'user-1',
        }),
      );
      expect(result).toEqual(mockGroup);
    });

    it('should throw ConflictException on duplicate group name', async () => {
      findByProjectAndNameInsensitiveMock.mockResolvedValueOnce(mockGroup);

      await expect(
        service.create('proj-1', { name: 'backend' }, 'user-1'),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw BadRequestException if any memberId is not in project', async () => {
      findProjectMemberUserIdsMock.mockResolvedValueOnce(['user-1']);

      await expect(
        service.create(
          'proj-1',
          { name: 'QA', memberIds: ['user-1', 'outsider'] },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('update', () => {
    it('should throw NotFoundException if group is in a different project', async () => {
      findByIdMock.mockResolvedValueOnce({
        ...mockGroup,
        projectId: 'other-proj',
      });

      await expect(
        service.update('proj-1', 'group-1', { name: 'Frontend' }, 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ConflictException if renaming to an existing group name', async () => {
      findByIdMock.mockResolvedValueOnce(mockGroup);
      findByProjectAndNameInsensitiveMock.mockResolvedValueOnce({
        ...mockGroup,
        id: 'group-2',
        name: 'Frontend',
      });

      await expect(
        service.update('proj-1', 'group-1', { name: 'Frontend' }, 'user-1'),
      ).rejects.toThrow(ConflictException);
    });

    it('should update group name and members and emit group.changed', async () => {
      findByIdMock.mockResolvedValueOnce(mockGroup);
      findProjectMemberUserIdsMock.mockResolvedValueOnce(['user-1', 'user-2']);

      await service.update(
        'proj-1',
        'group-1',
        { name: 'Core', memberIds: ['user-1', 'user-2'] },
        'user-1',
      );

      expect(updateMock).toHaveBeenCalledWith('group-1', {
        name: 'Core',
        memberIds: ['user-1', 'user-2'],
      });
      expect(emitProjectEventMock).toHaveBeenCalledWith(
        'proj-1',
        expect.objectContaining({
          type: 'group.changed',
          actorId: 'user-1',
        }),
      );
    });
  });

  describe('delete', () => {
    it('should delete group and emit group.changed', async () => {
      findByIdMock.mockResolvedValueOnce(mockGroup);

      const result = await service.delete('proj-1', 'group-1', 'user-1');

      expect(deleteMock).toHaveBeenCalledWith('group-1');
      expect(emitProjectEventMock).toHaveBeenCalledWith(
        'proj-1',
        expect.objectContaining({
          type: 'group.changed',
          actorId: 'user-1',
        }),
      );
      expect(result).toEqual({ message: 'Group deleted successfully' });
    });

    it('should throw NotFoundException when deleting a missing group', async () => {
      findByIdMock.mockResolvedValueOnce(null);

      await expect(
        service.delete('proj-1', 'missing', 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
