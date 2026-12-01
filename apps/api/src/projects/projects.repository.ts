import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma, ProjectRole } from '../generated/prisma/client.js';

const MEMBER_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  jobTitle: true,
  bio: true,
  avatarVersion: true,
} as const;

@Injectable()
export class ProjectsRepository {
  constructor(private readonly prisma: PrismaService) { }

  /**
   * Creates a new project in the database and automatically assigns
   * the creator as the initial member with the OWNER role.
   */
  async create(data: { name: string; description?: string; ownerId: string }) {
    return this.prisma.project.create({
      data: {
        name: data.name,
        description: data.description,
        ownerId: data.ownerId,
        members: {
          create: {
            userId: data.ownerId,
            role: ProjectRole.OWNER,
          },
        },
      },
    });
  }

  /**
   * Retrieves all projects where the user is an owner or invited member.
   */
  async findAllForUser(userId: string) {
    return this.prisma.project.findMany({
      where: {
        members: {
          some: { userId },
        },
      },
      include: {
        members: {
          where: { userId },
          select: { role: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Legacy method for owner-only queries.
   */
  async findAllByOwnerId(ownerId: string) {
    return this.findAllForUser(ownerId);
  }

  /**
   * Retrieves a single project by its unique ID.
   */
  async findById(id: string) {
    return this.prisma.project.findUnique({
      where: { id },
    });
  }

  /**
   * Updates an existing project's name or description.
   */
  async update(id: string, data: Prisma.ProjectUpdateInput) {
    return this.prisma.project.update({
      where: { id },
      data,
    });
  }

  /**
   * Deletes a project by its unique ID.
   */
  async delete(id: string) {
    return this.prisma.project.delete({
      where: { id },
    });
  }

  /**
   * Finds the membership record for a specific user within a project.
   */
  async findMember(projectId: string, userId: string) {
    return this.prisma.projectMember.findUnique({
      where: {
        userId_projectId: { userId, projectId },
      },
    });
  }

  /**
   * Finds a member record by its unique member ID.
   */
  async findMemberById(memberId: string) {
    return this.prisma.projectMember.findUnique({
      where: { id: memberId },
    });
  }

  /**
   * Lists all members of a project, including user names and emails.
   */
  async findAllMembers(projectId: string) {
    return this.prisma.projectMember.findMany({
      where: { projectId },
      include: {
        user: {
          select: MEMBER_USER_SELECT,
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Adds a user to a project with a specific role.
   */
  async addMember(projectId: string, userId: string, role: ProjectRole) {
    return this.prisma.projectMember.create({
      data: {
        projectId,
        userId,
        role,
      },
      include: {
        user: {
          select: MEMBER_USER_SELECT,
        },
      },
    });
  }

  /**
   * Updates the role of an existing project member.
   */
  async updateMemberRole(memberId: string, role: ProjectRole) {
    return this.prisma.projectMember.update({
      where: { id: memberId },
      data: { role },
      include: {
        user: {
          select: MEMBER_USER_SELECT,
        },
      },
    });
  }

  /**
   * Removes a member from a project.
   */
  async removeMember(memberId: string) {
    return this.prisma.projectMember.delete({
      where: { id: memberId },
    });
  }
}
