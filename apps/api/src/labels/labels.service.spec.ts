import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LabelsService } from './labels.service.js';
import { LabelsRepository } from './labels.repository.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

describe('LabelsService', () => {
  let service: LabelsService;
  let findAllByProjectMock: ReturnType<typeof vi.fn>;
  let findByProjectAndNameInsensitiveMock: ReturnType<typeof vi.fn>;
  let findByIdMock: ReturnType<typeof vi.fn>;
  let createMock: ReturnType<typeof vi.fn>;
  let deleteMock: ReturnType<typeof vi.fn>;
  let emitProjectEventMock: ReturnType<typeof vi.fn>;

  const mockLabel = {
    id: 'label-1',
    name: 'Backend',
    color: '#6366f1',
    projectId: 'proj-1',
    createdAt: new Date(),
  };

  beforeEach(() => {
    findAllByProjectMock = vi.fn();
    findByProjectAndNameInsensitiveMock = vi.fn();
    findByIdMock = vi.fn();
    createMock = vi.fn();
    deleteMock = vi.fn();
    emitProjectEventMock = vi.fn();

    const labelsRepository = {
      findAllByProject: findAllByProjectMock,
      findByProjectAndNameInsensitive: findByProjectAndNameInsensitiveMock,
      findById: findByIdMock,
      create: createMock,
      delete: deleteMock,
    } as unknown as LabelsRepository;

    const realtimeService = {
      emitProjectEvent: emitProjectEventMock,
    } as unknown as RealtimeService;

    service = new LabelsService(labelsRepository, realtimeService);
  });

  describe('findAllByProject', () => {
    it('should return all labels for a project', async () => {
      findAllByProjectMock.mockResolvedValueOnce([mockLabel]);

      const result = await service.findAllByProject('proj-1');

      expect(findAllByProjectMock).toHaveBeenCalledWith('proj-1');
      expect(result).toEqual([mockLabel]);
    });
  });

  describe('create', () => {
    it('should create a trimmed label and emit label.changed event', async () => {
      findByProjectAndNameInsensitiveMock.mockResolvedValueOnce(null);
      createMock.mockResolvedValueOnce(mockLabel);

      const result = await service.create(
        'proj-1',
        { name: '  Backend  ', color: '#6366f1' },
        'user-1',
      );

      expect(findByProjectAndNameInsensitiveMock).toHaveBeenCalledWith(
        'proj-1',
        'Backend',
      );
      expect(createMock).toHaveBeenCalledWith({
        projectId: 'proj-1',
        name: 'Backend',
        color: '#6366f1',
      });
      expect(emitProjectEventMock).toHaveBeenCalledWith(
        'proj-1',
        expect.objectContaining({
          type: 'label.changed',
          actorId: 'user-1',
        }),
      );
      expect(result).toEqual(mockLabel);
    });

    it('should throw BadRequestException when name is blank whitespace', async () => {
      await expect(
        service.create('proj-1', { name: '   ' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw ConflictException when label name already exists (case-insensitive)', async () => {
      findByProjectAndNameInsensitiveMock.mockResolvedValueOnce(mockLabel);

      await expect(
        service.create('proj-1', { name: '  backend ' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('delete', () => {
    it('should delete an existing label in the project and emit label.changed', async () => {
      findByIdMock.mockResolvedValueOnce(mockLabel);
      deleteMock.mockResolvedValueOnce(mockLabel);

      const result = await service.delete('proj-1', 'label-1', 'user-1');

      expect(deleteMock).toHaveBeenCalledWith('label-1');
      expect(emitProjectEventMock).toHaveBeenCalledWith(
        'proj-1',
        expect.objectContaining({
          type: 'label.changed',
          actorId: 'user-1',
        }),
      );
      expect(result).toEqual({ message: 'Label deleted successfully' });
    });

    it('should throw NotFoundException if label does not exist', async () => {
      findByIdMock.mockResolvedValueOnce(null);

      await expect(service.delete('proj-1', 'missing')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw NotFoundException if label belongs to another project', async () => {
      findByIdMock.mockResolvedValueOnce({
        ...mockLabel,
        projectId: 'proj-2',
      });

      await expect(service.delete('proj-1', 'label-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});

