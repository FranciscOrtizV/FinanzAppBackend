import {
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { TransactionType } from '../../common/enums/transaction-type.enum';

export class UpdateCategoryDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsEnum(TransactionType, {
    message: 'El tipo debe ser income o expense',
  })
  type?: TransactionType;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  icon?: string | null;
}
