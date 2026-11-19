import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ProjectsService } from './projects.service.js';
import { ProjectsRepository } from './projects.repository.js';
import { UsersRepository } from '../users/users.repository.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { NotificationType, ProjectRole } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';

describe('ProjectsService', () => {
  let service: ProjectsService;
  let createMock: ReturnType<typeof vi.fn>;
  let findAllForUserMock: ReturnType<typeof vi.fn>;
  let findByIdMock: ReturnType<typeof vi.fn>;
  let updateMock: ReturnType<typeof vi.fn>;
  let deleteMock: ReturnType<typeof vi.fn>;
  let findMemberMock: ReturnType<typeof vi.fn>;
  let findMemberByIdMock: ReturnType<typeof vi.fn>;
  let findAllMembersMock: ReturnType<typeof vi.fn>;
  let addMemberMock: ReturnType<typeof vi.fn>;
  let updateMemberRoleMock: ReturnType<typeof vi.fn>;
  let removeMemberMock: ReturnType<typeof vi.fn>;

  let findByEmailMock: ReturnType<typeof vi.fn>;

  const mockProject = {
    id: 'proj-1',
    name: 'Website Redesign',
    description: 'Landing page overhaul',
    ownerId: 'user-1',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockMember = {
    id: 'mem-1',
    projectId: 'proj-1',
    userId: 'user-2',
    role: ProjectRole.MEMBER,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    createMock = vi.fn();
    findAllForUserMock = vi.fn();
    findByIdMock = vi.fn();
    updateMock = vi.fn();
    deleteMock = vi.fn();
    findMemberMock = vi.fn();
    findMemberByIdMock = vi.fn();
    findAllMembersMock = vi.fn();
    addMemberMock = vi.fn();
    updateMemberRoleMock = vi.fn();
    removeMemberMock = vi.fn();

    findByEmailMock = vi.fn();

    const projectsRepository = {
      create: createMock,
      findAllForUser: findAllForUserMock,
      findById: findByIdMock,
      update: updateMock,
      delete: deleteMock,
      findMember: findMemberMock,
      findMemberById: findMemberByIdMock,
      findAllMembers: findAllMembersMock,
      addMember: addMemberMock,
      updateMemberRole: updateMemberRoleMock,
      removeMember: removeMemberMock,
    } as unknown as ProjectsRepository;

    const usersRepository = {
      findByEmail: findByEmailMock,
    } as unknown as UsersRepository;

    service = new ProjectsService(projectsRepository, usersRepository);
  });

  describe('create', () => {
    it('should create a project with trimmed inputs and ownerId', async () => {
      createMock.mockResolvedValueOnce(mockProject);

      const result = await service.create('user-1', {
        name: '  Website Redesign  ',
        description: '  Landing page overhaul  ',
      });

      expect(createMock).toHaveBeenCalledWith({
        name: 'Website Redesign',
        description: 'Landing page overhaul',
        ownerId: 'user-1',
      });
      expect(result).toEqual(mockProject);
    });
  });

  describe('findAll', () => {
    it('should return all projects belonging to user', async () => {
      findAllForUserMock.mockResolvedValueOnce([mockProject]);

      const result = await service.findAll('user-1');

      expect(findAllForUserMock).toHaveBeenCalledWith('user-1');
      expect(result).toEqual([mockProject]);
    });
  });

  describe('findOne', () => {
    it('should return project if it exists', async () => {
      findByIdMock.mockResolvedValueOnce(mockProject);

      const result = await service.findOne('user-1', 'proj-1');

      expect(result).toEqual(mockProject);
    });

    it('should throw NotFoundException if project does not exist', async () => {
      findByIdMock.mockResolvedValueOnce(null);

      await expect(service.findOne('user-1', 'non-existing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('addMember', () => {
    it('should add a user by email to the project', async () => {
      findByEmailMock.mockResolvedValueOnce({ id: 'user-2', email: 'test@example.com' });
      findMemberMock.mockResolvedValueOnce(null);
      addMemberMock.mockResolvedValueOnce(mockMember);

      const result = await service.addMember('proj-1', {
        email: 'test@example.com',
        role: ProjectRole.MEMBER,
      });

      expect(addMemberMock).toHaveBeenCalledWith('proj-1', 'user-2', ProjectRole.MEMBER);
      expect(result).toEqual(mockMember);
    });

    it('should throw NotFoundException if user with email is not registered', async () => {
      findByEmailMock.mockResolvedValueOnce(null);

      await expect(
        service.addMember('proj-1', { email: 'unknown@example.com' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if attempting to add member with OWNER role', async () => {
      findByEmailMock.mockResolvedValueOnce({ id: 'user-2', email: 'test@example.com' });

      await expect(
        service.addMember('proj-1', {
          email: 'test@example.com',
          role: ProjectRole.OWNER,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw ConflictException if user is already a member', async () => {
      findByEmailMock.mockResolvedValueOnce({ id: 'user-2', email: 'test@example.com' });
      findMemberMock.mockResolvedValueOnce(mockMember);

      await expect(
        service.addMember('proj-1', { email: 'test@example.com' }),
      ).rejects.toThrow(ConflictException);
    });

    it('should notify added user with project name when NotificationsService is available', async () => {
      const notifyUserMock = vi.fn().mockResolvedValueOnce({});
      const projectsRepo = {
        findById: findByIdMock,
        findMember: findMemberMock,
        addMember: addMemberMock,
      } as unknown as ProjectsRepository;
      const usersRepo = {
        findByEmail: findByEmailMock,
      } as unknown as UsersRepository;
      const notificationsService = {
        notifyUser: notifyUserMock,
      } as unknown as NotificationsService;

      const serviceWithNotifications = new ProjectsService(
        projectsRepo,
        usersRepo,
        notificationsService,
      );

      findByEmailMock.mockResolvedValueOnce({ id: 'user-2', email: 'test@example.com' });
      findMemberMock.mockResolvedValueOnce(null);
      addMemberMock.mockResolvedValueOnce(mockMember);
      findByIdMock.mockResolvedValueOnce(mockProject);

      await serviceWithNotifications.addMember('proj-1', {
        email: 'test@example.com',
        role: ProjectRole.MEMBER,
      });

      expect(notifyUserMock).toHaveBeenCalledWith({
        userId: 'user-2',
        type: NotificationType.PROJECT_MEMBER_ADDED,
        message: 'You were added to project "Website Redesign"',
        projectId: 'proj-1',
      });
    });
  });

  describe('updateMemberRole', () => {
    it('should update member role', async () => {
      findMemberByIdMock.mockResolvedValueOnce(mockMember);
      updateMemberRoleMock.mockResolvedValueOnce({
        ...mockMember,
        role: ProjectRole.ADMIN,
      });

      const result = await service.updateMemberRole('proj-1', 'mem-1', {
        role: ProjectRole.ADMIN,
      });

      expect(updateMemberRoleMock).toHaveBeenCalledWith('mem-1', ProjectRole.ADMIN);
      expect(result.role).toBe(ProjectRole.ADMIN);
    });

    it('should throw ForbiddenException when attempting to change the OWNER role', async () => {
      findMemberByIdMock.mockResolvedValueOnce({
        ...mockMember,
        role: ProjectRole.OWNER,
      });

      await expect(
        service.updateMemberRole('proj-1', 'mem-1', {
          role: ProjectRole.ADMIN,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('removeMember', () => {
    it('should remove member from project', async () => {
      findMemberByIdMock.mockResolvedValueOnce(mockMember);
      removeMemberMock.mockResolvedValueOnce(mockMember);

      const result = await service.removeMember('proj-1', 'mem-1');

      expect(removeMemberMock).toHaveBeenCalledWith('mem-1');
      expect(result).toEqual({ message: 'Member removed from project successfully' });
    });

    it('should throw ForbiddenException if trying to remove the OWNER', async () => {
      findMemberByIdMock.mockResolvedValueOnce({
        ...mockMember,
        role: ProjectRole.OWNER,
      });

      await expect(service.removeMember('proj-1', 'mem-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });
});
