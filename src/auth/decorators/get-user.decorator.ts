import {
  createParamDecorator,
  ExecutionContext,
  InternalServerErrorException,
} from '@nestjs/common';
import { User } from '../../users/entities/user.entity';

type UserField = {
  [
    K in keyof User as User[K] extends (...args: never[]) => unknown ? never : K
  ]: User[K];
};

export const GetUser = createParamDecorator(
  (data: keyof UserField | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<{ user?: User }>();
    const user = request.user;

    if (!user) {
      throw new InternalServerErrorException(
        'Usuario no encontrado en la petición',
      );
    }

    if (!data) {
      return user;
    }

    return user[data];
  },
);
