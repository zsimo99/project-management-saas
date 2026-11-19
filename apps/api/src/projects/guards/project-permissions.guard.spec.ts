import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ProjectPermissionsGuard } from './project-permissions.guard.js';
import { Reflector } from '@nestjs/core';
import { ProjectsRepository } from '../projects.repository.js';
import { ExecutionContext, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ProjectPermission } from '../permissions/project-permissions.js';
import { ProjectRole } from '../../generated/prisma/client.js';

describe('ProjectPermissionsGuard', () => {
  let guard: ProjectPermissionsGuard;
  let getMetadataMock: ReturnType<typeof vi.fn>;
  let findByIdMock: ReturnType<typeof vi.fn>;
  let findMemberMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    getMetadataMock = vi.fn();
    findByIdMock = vi.fn();
    findMemberMock = vi.fn();

    const reflector = {
      get: getMetadataMock,
    } as unknown as Reflector;

    const repository = {
      findById: findByIdMock,
      findMember: findMemberMock,
    } as unknown as ProjectsRepository;

    guard = new ProjectPermissionsGuard(reflector, repository);
  });

  function createMockContext(params: Record<string, string>, user?: { id: string }) {
    const request = {
      params,
      user,
    };

    return {
      getHandler: () => ({}),
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as unknown as ExecutionContext;
  }

  it('should allow route if no permission is required', async () => {
    getMetadataMock.mockReturnValueOnce(undefined);
    const context = createMockContext({ id: 'proj-1' }, { id: 'user-1' });

    const result = await guard.canActivate(context);
    expect(result).toBe(true);
  });

  it('should throw NotFoundException if project does not exist', async () => {
    getMetadataMock.mockReturnValueOnce(ProjectPermission.PROJECT_VIEW);
    findByIdMock.mockResolvedValueOnce(null);
    const context = createMockContext({ id: 'proj-1' }, { id: 'user-1' });

    await expect(guard.canActivate(context)).rejects.toThrow(NotFoundException);
  });

  it('should throw ForbiddenException if user is not a member of the project', async () => {
    getMetadataMock.mockReturnValueOnce(ProjectPermission.PROJECT_VIEW);
    findByIdMock.mockResolvedValueOnce({ id: 'proj-1' });
    findMemberMock.mockResolvedValueOnce(null);
    const context = createMockContext({ id: 'proj-1' }, { id: 'user-1' });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('should throw ForbiddenException if member role lacks the required permission', async () => {
    getMetadataMock.mockReturnValueOnce(ProjectPermission.PROJECT_DELETE);
    findByIdMock.mockResolvedValueOnce({ id: 'proj-1' });
    // VIEWER does not have PROJECT_DELETE
    findMemberMock.mockResolvedValueOnce({ role: ProjectRole.VIEWER });
    const context = createMockContext({ id: 'proj-1' }, { id: 'user-1' });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('should allow request if member role has the required permission', async () => {
    getMetadataMock.mockReturnValueOnce(ProjectPermission.PROJECT_DELETE);
    findByIdMock.mockResolvedValueOnce({ id: 'proj-1' });
    // OWNER has PROJECT_DELETE
    findMemberMock.mockResolvedValueOnce({ role: ProjectRole.OWNER });
    const context = createMockContext({ id: 'proj-1' }, { id: 'user-1' });

    const result = await guard.canActivate(context);
    expect(result).toBe(true);
  });

  it('should allow MEMBER to perform TASK_COMMENT and block VIEWER', async () => {
    getMetadataMock.mockReturnValueOnce(ProjectPermission.TASK_COMMENT);
    findByIdMock.mockResolvedValueOnce({ id: 'proj-1' });
    findMemberMock.mockResolvedValueOnce({ role: ProjectRole.MEMBER });
    const memberCtx = createMockContext({ projectId: 'proj-1' }, { id: 'user-1' });
    expect(await guard.canActivate(memberCtx)).toBe(true);

    getMetadataMock.mockReturnValueOnce(ProjectPermission.TASK_COMMENT);
    findByIdMock.mockResolvedValueOnce({ id: 'proj-1' });
    findMemberMock.mockResolvedValueOnce({ role: ProjectRole.VIEWER });
    const viewerCtx = createMockContext({ projectId: 'proj-1' }, { id: 'user-2' });
    await expect(guard.canActivate(viewerCtx)).rejects.toThrow(ForbiddenException);
  });
});

