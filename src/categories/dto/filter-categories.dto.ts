import { IsEnum, IsOptional } from 'class-validator';
import { TransactionType } from '../../common/enums/transaction-type.enum';

export enum CategoryScope {
  ALL = 'all',
  GENERAL = 'general',
  PERSONAL = 'personal',
}

export class FilterCategoriesDto {
  @IsOptional()
  @IsEnum(TransactionType, {
    message: 'El tipo debe ser income o expense',
  })
  type?: TransactionType;

  @IsOptional()
  @IsEnum(CategoryScope, {
    message: 'El alcance debe ser all, general o personal',
  })
  scope?: CategoryScope;
}
