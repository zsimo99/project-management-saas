import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class LabelsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lists all labels belonging to a project sorted alphabetically.
   */
  async findAllByProject(projectId: string) {
    return this.prisma.label.findMany({
      where: { projectId },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Finds a label in a project using a case-insensitive name match.
   */
  async findByProjectAndNameInsensitive(projectId: string, name: string) {
    return this.prisma.label.findFirst({
      where: {
        projectId,
        name: { equals: name, mode: 'insensitive' },
      },
    });
  }

  /**
   * Finds a single label by ID.
   */
  async findById(id: string) {
    return this.prisma.label.findUnique({
      where: { id },
    });
  }

  /**
   * Creates a new project label.
   */
  async create(data: { projectId: string; name: string; color?: string }) {
    return this.prisma.label.create({
      data,
    });
  }

  /**
   * Deletes a label by ID.
   */
  async delete(id: string) {
    return this.prisma.label.delete({
      where: { id },
    });
  }
}

