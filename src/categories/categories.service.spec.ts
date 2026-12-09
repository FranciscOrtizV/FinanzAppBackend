import {
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { FindOptionsWhere } from 'typeorm';
import { TransactionType } from '../common/enums/transaction-type.enum';
import { CategoriesService } from './categories.service';
import { CategoryScope } from './dto/filter-categories.dto';
import { Category } from './entities/category.entity';

describe('CategoriesService', () => {
  let service: CategoriesService;

  const categoryRepository = {
    create: jest.fn((category: Partial<Category>) => category),
    save: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    delete: jest.fn(),
  };

  const userId = 'user-1';

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CategoriesService,
        {
          provide: getRepositoryToken(Category),
          useValue: categoryRepository,
        },
      ],
    }).compile();

    service = module.get(CategoriesService);
  });

  it('crea una categoría personal del usuario autenticado', async () => {
    categoryRepository.findOne.mockResolvedValue(null);
    categoryRepository.save.mockImplementation((category: Partial<Category>) =>
      Promise.resolve({ id: 'cat-1', ...category }),
    );

    const result = await service.create(userId, {
      name: '  Mascotas  ',
      type: TransactionType.EXPENSE,
      icon: '   ',
    });

    expect(categoryRepository.create).toHaveBeenCalledWith({
      name: 'Mascotas',
      type: TransactionType.EXPENSE,
      icon: null,
      userId,
    });
    expect(result.userId).toBe(userId);
  });

  it('rechaza un nombre que ya existe como categoría general', async () => {
    categoryRepository.findOne.mockResolvedValue({
      id: 'general-1',
      name: 'Comida',
      type: TransactionType.EXPENSE,
      userId: null,
    });

    await expect(
      service.create(userId, {
        name: 'comida',
        type: TransactionType.EXPENSE,
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(categoryRepository.save).not.toHaveBeenCalled();
  });

  it('lista primero las categorías generales y después las del usuario', async () => {
    let where: FindOptionsWhere<Category>[] = [];
    categoryRepository.find.mockImplementation(
      (options: { where: FindOptionsWhere<Category>[] }) => {
        where = options.where;
        return Promise.resolve([
          {
            id: 'personal-1',
            name: 'Café',
            userId,
            type: TransactionType.EXPENSE,
          },
          {
            id: 'general-1',
            name: 'Transporte',
            userId: null,
            type: TransactionType.EXPENSE,
          },
        ]);
      },
    );

    const result = await service.findAll(userId, {
      type: TransactionType.EXPENSE,
      scope: CategoryScope.ALL,
    });

    expect(result.map((category) => category.id)).toEqual([
      'general-1',
      'personal-1',
    ]);
    expect(where).toHaveLength(2);
    expect(where[0]?.type).toBe(TransactionType.EXPENSE);
    expect(where[1]?.userId).toBe(userId);
  });

  it('filtra solo las categorías del usuario', async () => {
    let where: FindOptionsWhere<Category>[] = [];
    categoryRepository.find.mockImplementation(
      (options: { where: FindOptionsWhere<Category>[] }) => {
        where = options.where;
        return Promise.resolve([]);
      },
    );

    await service.findAll(userId, { scope: CategoryScope.PERSONAL });

    expect(where).toHaveLength(1);
    expect(where[0]?.userId).toBe(userId);
  });

  it('no modifica una categoría general', async () => {
    categoryRepository.findOne.mockResolvedValue({
      id: 'general-1',
      name: 'Transporte',
      type: TransactionType.EXPENSE,
      userId: null,
    });

    await expect(
      service.update(userId, 'general-1', { name: 'Movilidad' }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(categoryRepository.save).not.toHaveBeenCalled();
  });

  it('no elimina una categoría general', async () => {
    categoryRepository.findOne.mockResolvedValue({
      id: 'general-1',
      name: 'Transporte',
      type: TransactionType.EXPENSE,
      userId: null,
    });

    await expect(service.remove(userId, 'general-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    expect(categoryRepository.delete).not.toHaveBeenCalled();
  });

  it('impide eliminar una categoría con transacciones asociadas', async () => {
    categoryRepository.findOne.mockResolvedValue({
      id: 'personal-1',
      name: 'Café',
      type: TransactionType.EXPENSE,
      userId,
    });
    categoryRepository.delete.mockRejectedValue({
      driverError: { code: '23503' },
    });

    await expect(service.remove(userId, 'personal-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('responde no encontrada si la categoría no es visible para el usuario', async () => {
    categoryRepository.findOne.mockResolvedValue(null);

    await expect(service.findOne(userId, 'otra')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('responde error interno si la base de datos falla de forma inesperada', async () => {
    categoryRepository.findOne.mockResolvedValue({
      id: 'personal-1',
      name: 'Café',
      type: TransactionType.EXPENSE,
      userId,
    });
    categoryRepository.delete.mockRejectedValue(new Error('boom'));

    await expect(service.remove(userId, 'personal-1')).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
  });
});
