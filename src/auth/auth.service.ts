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
    
    this.logger.log(`Verificando que no exista un usuario con el email: ${email}.`);
    const existingUser = await this.userRepository.findOneBy({ email });
    if (existingUser) {
      throw new ConflictException(
        `Ya existe un usuario registrado con el email: ${email}`,
      );
    }
    this.logger.log(`No existe un usuario con el email: ${email}.`);

    try {
      this.logger.log(`Creando usuario con el email: ${email}.`);
      const user = this.userRepository.create({
        name: registerUserDto.name.trim(),
        paternalLastName: registerUserDto.paternalLastName.trim(),
        maternalLastName: registerUserDto.maternalLastName.trim(),
        email,
        passwordHash: bcrypt.hashSync(registerUserDto.password, 10),
      });

      this.logger.log(`Guardando usuario en la base de datos.`);
      const savedUser = await this.userRepository.save(user);

      this.logger.log(`Usuario creado exitosamente.`);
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
      this.logger.error(`Error al crear el usuario: ${error}.`);
      this.handleDbErrors(error);
    }
  }

  async login(loginUserDto: LoginUserDto): Promise<AuthTokens> {
    const email = loginUserDto.email.toLowerCase().trim();

    this.logger.log(`Buscando usuario con el email: ${email}.`);
    const user = await this.userRepository.findOne({
      where: { email },
      select: { id: true, passwordHash: true },
    });

    this.logger.log(`Usuario encontrado: ${user ? 'Sí' : 'No'}.`);
    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    this.logger.log(`Comparando contraseña con hash.`);
    const passwordMatches = bcrypt.compareSync(
      loginUserDto.password,
      user.passwordHash,
    );

    this.logger.log(`Contraseña coincide: ${passwordMatches ? 'Sí' : 'No'}.`);
    if (!passwordMatches) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    return this.generateTokens(user.id);
  }

  async refreshTokens(refreshToken: string): Promise<AuthTokens> {
    try {

      this.logger.log(`Verificando token de refresco.`);
      const decoded = this.jwtService.verify<JwtPayload>(refreshToken);

      this.logger.log(`Token de refresco verificado: ${decoded.type !== 'refresh' || !decoded.id ? 'No' : 'Sí'}.`);
      if (decoded.type !== 'refresh' || !decoded.id) {
        throw new UnauthorizedException('Refresh token inválido o expirado');
      }

      this.logger.log(`Buscando usuario con el id: ${decoded.id}.`);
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
    this.logger.log(`Generando tokens.`);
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
    this.logger.log(`Firmando token.`);
    return this.jwtService.sign(payload, { expiresIn });
  }

  private getExpiresIn(
    key: string,
    fallback: string,
  ): JwtSignOptions['expiresIn'] {
    this.logger.log(`Obteniendo tiempo de expiración.`);
    return (this.configService.get<string>(key) ||
      fallback) as JwtSignOptions['expiresIn'];
  }

  private handleDbErrors(error: unknown): never {
    this.logger.error(`Error al manejar errores de la base de datos: ${error}.`);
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
    this.logger.log(`Verificando si es una violación de unicidad.`);
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === '23505'
    );
  }
}
