import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { User } from '../users/entities/user.entity';
import { AuthService } from './auth.service';
import { JwtPayload } from './interfaces/jwt-payload.interface';

describe('AuthService', () => {
  let service: AuthService;
  let jwtService: JwtService;
  const userRepository = {
    findOne: jest.fn(),
    findOneBy: jest.fn(),
    create: jest.fn((user: Partial<User>) => user),
    save: jest.fn(),
  };

  const registerDto = {
    name: 'Ana',
    paternalLastName: 'Pérez',
    maternalLastName: 'Soto',
    email: 'Ana@Test.com',
    password: 'Secret1',
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: 'test-secret',
          signOptions: { expiresIn: '3h' },
        }),
      ],
      providers: [
        AuthService,
        {
          provide: getRepositoryToken(User),
          useValue: userRepository,
        },
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) => {
              const values: Record<string, string> = {
                JWT_ACCESS_EXPIRES: '3h',
                JWT_REFRESH_EXPIRES: '4h',
              };
              return values[key];
            },
          },
        },
      ],
    }).compile();

    service = module.get(AuthService);
    jwtService = module.get(JwtService);
  });

  it('registra un usuario sin devolver el hash', async () => {
    userRepository.findOneBy.mockResolvedValue(null);
    userRepository.save.mockImplementation((user: Partial<User>) =>
      Promise.resolve({
        id: 'user-id',
        ...user,
      }),
    );

    const result = await service.register(registerDto);
    const createdUser = userRepository.create.mock.calls[0][0];

    expect(result).not.toHaveProperty('passwordHash');
    expect(result.email).toBe('ana@test.com');
    expect(createdUser.email).toBe('ana@test.com');
    expect(createdUser.passwordHash?.startsWith('$2')).toBe(true);
    expect(createdUser.passwordHash).not.toBe(registerDto.password);
  });

  it('rechaza un email ya registrado', async () => {
    userRepository.findOneBy.mockResolvedValue({ id: 'user-id' });

    await expect(service.register(registerDto)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('entrega access y refresh token al iniciar sesión', async () => {
    userRepository.findOne.mockResolvedValue({
      id: 'user-id',
      passwordHash: bcrypt.hashSync('Secret1', 10),
    });

    const tokens = await service.login({
      email: 'Ana@Test.com',
      password: 'Secret1',
    });

    const access = jwtService.verify<JwtPayload>(tokens.accessToken);
    const refresh = jwtService.verify<JwtPayload>(tokens.refreshToken);

    expect(access.id).toBe('user-id');
    expect(access.type).toBe('access');
    expect(refresh.id).toBe('user-id');
    expect(refresh.type).toBe('refresh');
    expect(userRepository.findOne).toHaveBeenCalledWith({
      where: { email: 'ana@test.com' },
      select: { id: true, passwordHash: true },
    });
  });

  it('rechaza credenciales inválidas', async () => {
    userRepository.findOne.mockResolvedValue({
      id: 'user-id',
      passwordHash: bcrypt.hashSync('Secret1', 10),
    });

    await expect(
      service.login({ email: 'ana@test.com', password: 'OtraClave1' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('renueva los tokens solo con un refresh token', async () => {
    userRepository.findOne.mockResolvedValue({
      id: 'user-id',
      passwordHash: bcrypt.hashSync('Secret1', 10),
    });
    userRepository.findOneBy.mockResolvedValue({ id: 'user-id' });

    const tokens = await service.login({
      email: 'ana@test.com',
      password: 'Secret1',
    });

    await expect(
      service.refreshTokens(tokens.accessToken),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const renewed = await service.refreshTokens(tokens.refreshToken);
    const access = jwtService.verify<JwtPayload>(renewed.accessToken);

    expect(access.type).toBe('access');
    expect(access.id).toBe('user-id');
  });
});
