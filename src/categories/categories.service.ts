import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, IsNull, Not, Repository } from 'typeorm';
import { TransactionType } from '../common/enums/transaction-type.enum';
import { CreateCategoryDto } from './dto/create-category.dto';
import {
  CategoryScope,
  FilterCategoriesDto,
} from './dto/filter-categories.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { Category } from './entities/category.entity';

@Injectable()
export class CategoriesService {
  private readonly logger = new Logger(CategoriesService.name);

  constructor(
    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,
  ) {}

  async create( userId: string, createCategoryDto: CreateCategoryDto ): Promise<Category> {

    this.logger.log(`Creando categoría.`);
    const name = this.normalizeName(createCategoryDto.name);

    this.logger.log(`Verificando si la categoría es única.`);
    await this.ensureUnique(userId, name, createCategoryDto.type);

    this.logger.log(`Creando categoría en la base de datos.`);
    const category = this.categoryRepository.create({
      name,
      type: createCategoryDto.type,
      icon: this.normalizeIcon(createCategoryDto.icon),
      userId,
    });

    this.logger.log(`Guardando categoría en la base de datos.`);
    try {
      return await this.categoryRepository.save(category);
    } catch (error) {
      this.logger.error(`Error al crear la categoría: ${error}.`);
      this.handleDbErrors(error);
    }
  }

  async findAll(
    userId: string,
    filter: FilterCategoriesDto,
  ): Promise<Category[]> {
    
    this.logger.log(`Buscando todas las categorías.`);
    const typeCondition: FindOptionsWhere<Category> = filter.type ? { type: filter.type }: {};
    const where: FindOptionsWhere<Category>[] = [];

    this.logger.log(`Verificando si el scope es personal.`);
    if (filter.scope !== CategoryScope.PERSONAL) {
      where.push({ ...typeCondition, userId: IsNull() });
    }

    this.logger.log(`Verificando si el scope es general.`);
    if (filter.scope !== CategoryScope.GENERAL) {
      where.push({ ...typeCondition, userId });
    }

    this.logger.log(`Buscando categorías en la base de datos.`);
    const categories = await this.categoryRepository.find({ where });

    this.logger.log(`Ordenando categorías.`);
    return [...categories].sort((left, right) => {
      const scopeOrder =
        Number(left.userId !== null) - Number(right.userId !== null);

      if (scopeOrder !== 0) {
        return scopeOrder;
      }

      return left.name.localeCompare(right.name, 'es', { sensitivity: 'base' });
    });
  }

  async findOne(userId: string, id: string): Promise<Category> {
    this.logger.log(`Buscando categoría visible.`);
    return this.findVisible(userId, id);
  }

  async update(
    userId: string,
    id: string,
    updateCategoryDto: UpdateCategoryDto,
  ): Promise<Category> {

    this.logger.log(`Buscando categoría visible.`);
    const category = await this.findVisible(userId, id);
    this.assertOwned(category);

    this.logger.log(`Normalizando nombre.`);
    const name =
      updateCategoryDto.name !== undefined
        ? this.normalizeName(updateCategoryDto.name)
        : category.name;
    const type = updateCategoryDto.type ?? category.type;

    this.logger.log(`Verificando si la categoría es única.`);
    await this.ensureUnique(userId, name, type, category.id);

    this.logger.log(`Actualizando categoría.`);
    category.name = name;
    category.type = type;

    if (updateCategoryDto.icon !== undefined) {
      category.icon = this.normalizeIcon(updateCategoryDto.icon);
    }

    this.logger.log(`Guardando categoría en la base de datos.`);
    try {
      return await this.categoryRepository.save(category);
    } catch (error) {
      this.handleDbErrors(error);
    }
  }

  async remove(userId: string, id: string): Promise<Category> {
    this.logger.log(`Eliminando categoría.`);
    const category = await this.findVisible(userId, id);
    this.assertOwned(category);

    try {
      this.logger.log(`Eliminando categoría en la base de datos.`);
      await this.categoryRepository.delete(category.id);
      return category;
    } catch (error) {
      this.handleDeleteError(error);
    }
  }

  private async findVisible(userId: string, id: string): Promise<Category> {
      
    this.logger.log(`Buscando categoría visible.`);
    const category = await this.categoryRepository.findOne({
      where: [
        { id, userId: IsNull() },
        { id, userId },
      ],
    });

    this.logger.log(`Categoría encontrada: ${category ? 'Sí' : 'No'}.`);
    if (!category) {
      throw new NotFoundException(`Categoría con id ${id} no encontrada`);
    }

    return category;
  }

  private assertOwned(category: Category): void {
    if (!category.userId) {
      throw new ForbiddenException(
        'Las categorías generales no se pueden modificar ni eliminar',
      );
    }
  }

  private async ensureUnique(
    userId: string,
    name: string,
    type: TransactionType,
    excludeId?: string,
  ): Promise<void> {

    this.logger.log(`Verificando si la categoría es única.`);
    const idFilter = excludeId ? { id: Not(excludeId) } : {};
    const nameMatch = ILike(this.escapeLike(name));

    this.logger.log(`Buscando categoría con el nombre: ${name}.`);
    const existing = await this.categoryRepository.findOne({
      where: [
        { ...idFilter, name: nameMatch, type, userId: IsNull() },
        { ...idFilter, name: nameMatch, type, userId },
      ],
    });

    this.logger.log(`Categoría encontrada: ${existing ? 'Sí' : 'No'}.`);
    if (!existing) {
      this.logger.log(`Categoría única.`);
      return;
    }

    this.logger.log(`Categoría no encontrada.`);
    const scope = existing.userId
      ? 'en tus categorías'
      : 'entre las categorías generales';

    this.logger.error(`Categoría no única: ${existing.name}.`);
    throw new ConflictException(
      `Ya existe una categoría ${scope} llamada "${existing.name}" para el tipo ${type}`,
    );
  }

  private normalizeName(name: string): string {
    const trimmed = name.trim();

    if (!trimmed) {
      throw new BadRequestException(
        'El nombre de la categoría no puede estar vacío',
      );
    }

    return trimmed;
  }

  private normalizeIcon(icon: string | null | undefined): string | null {
    this.logger.log(`Normalizando icono.`);
    if (icon === undefined || icon === null) {
      return null;
    }

    const trimmed = icon.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private escapeLike(value: string): string {
    return value.replace(/[\\%_]/g, (match) => `\\${match}`);
  }

  private handleDeleteError(error: unknown): never {
    this.logger.log(`Manejando error de eliminación.`);
    if (this.getDatabaseErrorCode(error) === '23503') {
      throw new ConflictException(
        'No se puede eliminar la categoría porque tiene transacciones asociadas',
      );
    }

    this.handleDbErrors(error);
  }

  private handleDbErrors(error: unknown): never {
    if (this.getDatabaseErrorCode(error) === '23505') {
      throw new ConflictException(
        'Ya existe una categoría con ese nombre y tipo',
      );
    }

    this.logger.error(error);
    throw new InternalServerErrorException(
      'Error inesperado, revisa los logs del servidor',
    );
  }

  private getDatabaseErrorCode(error: unknown): string | undefined {
    this.logger.log(`Obteniendo código de error de la base de datos.`);
    if (typeof error !== 'object' || error === null) {
      return undefined;
    }

    if ('code' in error && typeof error.code === 'string') {
      return error.code;
    }

    if (!('driverError' in error)) {
      return undefined;
    }

    const driverError = error.driverError;

    if (
      typeof driverError === 'object' &&
      driverError !== null &&
      'code' in driverError &&
      typeof driverError.code === 'string'
    ) {
      return driverError.code;
    }

    return undefined;
  }
}
