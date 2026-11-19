import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ProjectsRepository } from './projects.repository.js';
import { CreateProjectDto } from './dto/create-project.dto.js';
import { UpdateProjectDto } from './dto/update-project.dto.js';
import { AddMemberDto } from './dto/add-member.dto.js';
import { UpdateMemberRoleDto } from './dto/update-member-role.dto.js';
import { UsersRepository } from '../users/users.repository.js';
import { NotificationType, ProjectRole } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';

@Injectable()
export class ProjectsService {
  constructor(
    private readonly projectsRepository: ProjectsRepository,
    private readonly usersRepository: UsersRepository,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) { }

  /**
   * Creates a new project and automatically sets the creator as OWNER in ProjectMember.
   */
  async create(userId: string, dto: CreateProjectDto) {
    return this.projectsRepository.create({
      name: dto.name.trim(),
      description: dto.description?.trim(),
      ownerId: userId,
    });
  }

  /**
   * Returns all projects the user has access to (as owner or member).
   */
  async findAll(userId: string) {
    return this.projectsRepository.findAllForUser(userId);
  }

  /**
   * Returns a single project by ID.
   */
  async findOne(userId: string, projectId: string) {
    const project = await this.projectsRepository.findById(projectId);

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    return project;
  }

  /**
   * Updates project details.
   */
  async update(userId: string, projectId: string, dto: UpdateProjectDto) {
    return this.projectsRepository.update(projectId, {
      ...(dto.name !== undefined && { name: dto.name.trim() }),
      ...(dto.description !== undefined && { description: dto.description.trim() }),
    });
  }

  /**
   * Deletes a project.
   */
  async delete(userId: string, projectId: string) {
    await this.projectsRepository.delete(projectId);
    return { message: 'Project deleted successfully' };
  }

  /**
   * Lists all members of a project.
   */
  async findAllMembers(projectId: string) {
    return this.projectsRepository.findAllMembers(projectId);
  }

  /**
   * Adds an existing registered user to a project with a role.
   */
  async addMember(projectId: string, dto: AddMemberDto) {
    const email = dto.email.trim().toLowerCase();

    // 1. Look up user by email
    const user = await this.usersRepository.findByEmail(email);
    if (!user) {
      throw new NotFoundException(`User with email "${email}" not found`);
    }

    // 2. Prevent adding as OWNER (a project has only one owner)
    if (dto.role === ProjectRole.OWNER) {
      throw new BadRequestException('Cannot assign OWNER role to new members');
    }

    // 3. Check if user is already in the project
    const existingMember = await this.projectsRepository.findMember(
      projectId,
      user.id,
    );
    if (existingMember) {
      throw new ConflictException('User is already a member of this project');
    }

    // 4. Add the member
    const member = await this.projectsRepository.addMember(
      projectId,
      user.id,
      dto.role || ProjectRole.MEMBER,
    );

    if (this.notificationsService) {
      const project = await this.projectsRepository.findById(projectId);
      const projectName = project?.name ?? 'a project';
      await this.notificationsService.notifyUser({
        userId: user.id,
        type: NotificationType.PROJECT_MEMBER_ADDED,
        message: `You were added to project "${projectName}"`,
        projectId,
      });
    }

    return member;
  }

  /**
   * Updates an existing member's role.
   */
  async updateMemberRole(
    projectId: string,
    memberId: string,
    dto: UpdateMemberRoleDto,
  ) {
    const member = await this.projectsRepository.findMemberById(memberId);

    if (!member || member.projectId !== projectId) {
      throw new NotFoundException('Member not found in this project');
    }

    if (member.role === ProjectRole.OWNER) {
      throw new ForbiddenException('Cannot change the role of the project owner');
    }

    if (dto.role === ProjectRole.OWNER) {
      throw new BadRequestException('Cannot assign OWNER role');
    }

    return this.projectsRepository.updateMemberRole(memberId, dto.role);
  }

  /**
   * Removes a member from a project.
   */
  async removeMember(projectId: string, memberId: string) {
    const member = await this.projectsRepository.findMemberById(memberId);

    if (!member || member.projectId !== projectId) {
      throw new NotFoundException('Member not found in this project');
    }

    if (member.role === ProjectRole.OWNER) {
      throw new ForbiddenException('Cannot remove the project owner');
    }

    await this.projectsRepository.removeMember(memberId);
    return { message: 'Member removed from project successfully' };
  }
}
