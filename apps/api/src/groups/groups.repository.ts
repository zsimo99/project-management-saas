import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { TASK_USER_SELECT } from '../tasks/task-query.helpers.js';

const GROUP_INCLUDE = {
  members: {
    include: {
      user: { select: TASK_USER_SELECT },
    },
    orderBy: { addedAt: 'asc' as const },
  },
};

type RawGroup = {
  id: string;
  name: string;
  projectId: string;
  createdAt: Date;
  updatedAt: Date;
  members: Array<{
    user: { id: string; name: string; email: string };
  }>;
};

/**
 * Flattens Prisma join-table member records into clean user summaries.
 */
function mapGroup(raw: RawGroup) {
  return {
    id: raw.id,
    name: raw.name,
    projectId: raw.projectId,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    members: raw.members.map((m) => m.user),
  };
}

@Injectable()
export class GroupsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lists all member groups belonging to a project sorted alphabetically by name.
   */
  async findAllByProject(projectId: string) {
    const groups = await this.prisma.memberGroup.findMany({
      where: { projectId },
      include: GROUP_INCLUDE,
      orderBy: { name: 'asc' },
    });

    return groups.map(mapGroup);
  }

  /**
   * Finds a single member group by ID.
   */
  async findById(id: string) {
    const group = await this.prisma.memberGroup.findUnique({
      where: { id },
      include: GROUP_INCLUDE,
    });

    return group ? mapGroup(group) : null;
  }

  /**
   * Finds a group in a project using a case-insensitive name match.
   */
  async findByProjectAndNameInsensitive(projectId: string, name: string) {
    return this.prisma.memberGroup.findFirst({
      where: {
        projectId,
        name: { equals: name, mode: 'insensitive' },
      },
    });
  }

  /**
   * Returns the subset of userIds that are members of the given project.
   */
  async findProjectMemberUserIds(
    projectId: string,
    userIds: string[],
  ): Promise<string[]> {
    if (userIds.length === 0) {
      return [];
    }

    const members = await this.prisma.projectMember.findMany({
      where: {
        projectId,
        userId: { in: userIds },
      },
      select: { userId: true },
    });

    return members.map((m) => m.userId);
  }

  /**
   * Creates a new project member group along with initial members.
   */
  async create(data: { projectId: string; name: string; memberIds: string[] }) {
    const created = await this.prisma.memberGroup.create({
      data: {
        projectId: data.projectId,
        name: data.name,
        ...(data.memberIds.length > 0 && {
          members: {
            create: data.memberIds.map((userId) => ({ userId })),
          },
        }),
      },
      include: GROUP_INCLUDE,
    });

    return mapGroup(created);
  }

  /**
   * Updates a group's name and/or replaces its members atomically.
   */
  async update(
    id: string,
    data: { name?: string; memberIds?: string[] },
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      if (data.memberIds !== undefined) {
        await tx.memberGroupMember.deleteMany({ where: { groupId: id } });
        if (data.memberIds.length > 0) {
          await tx.memberGroupMember.createMany({
            data: data.memberIds.map((userId) => ({ groupId: id, userId })),
          });
        }
      }

      return tx.memberGroup.update({
        where: { id },
        data: {
          ...(data.name !== undefined && { name: data.name }),
        },
        include: GROUP_INCLUDE,
      });
    });

    return mapGroup(updated);
  }

  /**
   * Deletes a member group by ID.
   */
  async delete(id: string) {
    return this.prisma.memberGroup.delete({
      where: { id },
    });
  }
}
