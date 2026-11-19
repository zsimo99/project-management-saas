import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { LabelsRepository } from './labels.repository.js';
import { CreateLabelDto } from './dto/create-label.dto.js';
import { RealtimeService } from '../realtime/realtime.service.js';

@Injectable()
export class LabelsService {
  constructor(
    private readonly labelsRepository: LabelsRepository,
    @Optional() private readonly realtimeService?: RealtimeService,
  ) {}

  /**
   * Lists all labels in a project sorted alphabetically.
   */
  async findAllByProject(projectId: string) {
    return this.labelsRepository.findAllByProject(projectId);
  }

  /**
   * Creates a new label inside a project after verifying case-insensitive uniqueness.
   */
  async create(projectId: string, dto: CreateLabelDto, actorId?: string) {
    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException('Label name cannot be empty');
    }

    const existing =
      await this.labelsRepository.findByProjectAndNameInsensitive(
        projectId,
        name,
      );

    if (existing) {
      throw new ConflictException(
        'A label with this name already exists in this project',
      );
    }

    const label = await this.labelsRepository.create({
      projectId,
      name,
      ...(dto.color !== undefined && { color: dto.color }),
    });

    this.realtimeService?.emitProjectEvent(projectId, {
      type: 'label.changed',
      actorId,
      payload: { action: 'created', label },
    });

    return label;
  }

  /**
   * Deletes a label belonging to the project.
   */
  async delete(projectId: string, labelId: string, actorId?: string) {
    const label = await this.labelsRepository.findById(labelId);

    if (!label || label.projectId !== projectId) {
      throw new NotFoundException('Label not found in this project');
    }

    await this.labelsRepository.delete(labelId);

    this.realtimeService?.emitProjectEvent(projectId, {
      type: 'label.changed',
      actorId,
      payload: { action: 'deleted', labelId },
    });

    return { message: 'Label deleted successfully' };
  }
}

