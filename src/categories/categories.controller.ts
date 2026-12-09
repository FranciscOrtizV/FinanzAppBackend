import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Auth } from '../auth/decorators/auth.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { FilterCategoriesDto } from './dto/filter-categories.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

const categoryIdPipe = new ParseUUIDPipe({
  exceptionFactory: () =>
    new BadRequestException('El id de la categoría debe ser un UUID válido'),
});

@Controller('categories')
@Auth()
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Post()
  create(
    @GetUser('id') userId: string,
    @Body() createCategoryDto: CreateCategoryDto,
  ) {
    return this.categoriesService.create(userId, createCategoryDto);
  }

  @Get()
  findAll(@GetUser('id') userId: string, @Query() filter: FilterCategoriesDto) {
    return this.categoriesService.findAll(userId, filter);
  }

  @Get(':id')
  findOne(
    @GetUser('id') userId: string,
    @Param('id', categoryIdPipe) id: string,
  ) {
    return this.categoriesService.findOne(userId, id);
  }

  @Patch(':id')
  update(
    @GetUser('id') userId: string,
    @Param('id', categoryIdPipe) id: string,
    @Body() updateCategoryDto: UpdateCategoryDto,
  ) {
    return this.categoriesService.update(userId, id, updateCategoryDto);
  }

  @Delete(':id')
  remove(
    @GetUser('id') userId: string,
    @Param('id', categoryIdPipe) id: string,
  ) {
    return this.categoriesService.remove(userId, id);
  }
}
