import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { LoginUserDto } from './dto/login-user.dto';
import { RegisterUserDto } from './dto/register-user.dto';
import { AuthTokens } from './interfaces/auth-tokens.interface';
import { JwtPayload } from './interfaces/jwt-payload.interface';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async register(registerUserDto: RegisterUserDto) {
    const email = registerUserDto.email.toLowerCase().trim();

    const existingUser = await this.userRepository.findOneBy({ email });
    if (existingUser) {
      throw new ConflictException(
        `Ya existe un usuario registrado con el email: ${email}`,
      );
    }

    try {
      const user = this.userRepository.create({
        name: registerUserDto.name.trim(),
        paternalLastName: registerUserDto.paternalLastName.trim(),
        maternalLastName: registerUserDto.maternalLastName.trim(),
        email,
        passwordHash: bcrypt.hashSync(registerUserDto.password, 10),
      });

      const savedUser = await this.userRepository.save(user);

      return {
        id: savedUser.id,
        name: savedUser.name,
        paternalLastName: savedUser.paternalLastName,
        maternalLastName: savedUser.maternalLastName,
        email: savedUser.email,
        createdAt: savedUser.createdAt,
        updatedAt: savedUser.updatedAt,
      };
    } catch (error) {
      this.handleDbErrors(error);
    }
  }

  async login(loginUserDto: LoginUserDto): Promise<AuthTokens> {
    const email = loginUserDto.email.toLowerCase().trim();

    const user = await this.userRepository.findOne({
      where: { email },
      select: { id: true, passwordHash: true },
    });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const passwordMatches = bcrypt.compareSync(
      loginUserDto.password,
      user.passwordHash,
    );

    if (!passwordMatches) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    return this.generateTokens(user.id);
  }

  async refreshTokens(refreshToken: string): Promise<AuthTokens> {
    try {
      const decoded = this.jwtService.verify<JwtPayload>(refreshToken);

      if (decoded.type !== 'refresh' || !decoded.id) {
        throw new UnauthorizedException('Refresh token inválido o expirado');
      }

      const user = await this.userRepository.findOneBy({ id: decoded.id });

      if (!user) {
        throw new UnauthorizedException('Refresh token inválido o expirado');
      }

      return this.generateTokens(user.id);
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }

      throw new UnauthorizedException('Refresh token inválido o expirado');
    }
  }

  private generateTokens(userId: string): AuthTokens {
    return {
      accessToken: this.signToken(
        { id: userId, type: 'access' },
        this.getExpiresIn('JWT_ACCESS_EXPIRES', '3h'),
      ),
      refreshToken: this.signToken(
        { id: userId, type: 'refresh' },
        this.getExpiresIn('JWT_REFRESH_EXPIRES', '4h'),
      ),
    };
  }

  private signToken(
    payload: JwtPayload,
    expiresIn: JwtSignOptions['expiresIn'],
  ) {
    return this.jwtService.sign(payload, { expiresIn });
  }

  private getExpiresIn(
    key: string,
    fallback: string,
  ): JwtSignOptions['expiresIn'] {
    return (this.configService.get<string>(key) ||
      fallback) as JwtSignOptions['expiresIn'];
  }

  private handleDbErrors(error: unknown): never {
    if (this.isUniqueViolation(error)) {
      throw new ConflictException(
        'Ya existe un usuario registrado con ese email',
      );
    }

    this.logger.error(error);
    throw new InternalServerErrorException(
      'Error inesperado, revisa los logs del servidor',
    );
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === '23505'
    );
  }
}
