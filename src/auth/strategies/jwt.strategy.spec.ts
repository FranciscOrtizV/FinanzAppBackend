import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from '../../users/entities/user.entity';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;
  const userRepository = {
    findOneBy: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JwtStrategy,
        {
          provide: getRepositoryToken(User),
          useValue: userRepository,
        },
        {
          provide: ConfigService,
          useValue: {
            get: () => 'test-secret',
          },
        },
      ],
    }).compile();

    strategy = module.get(JwtStrategy);
  });

  it('acepta un access token de un usuario existente', async () => {
    const user = { id: 'user-id', email: 'ana@test.com' };
    userRepository.findOneBy.mockResolvedValue(user);

    await expect(
      strategy.validate({ id: 'user-id', type: 'access' }),
    ).resolves.toBe(user);
  });

  it('rechaza un refresh token usado como access token', async () => {
    await expect(
      strategy.validate({ id: 'user-id', type: 'refresh' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(userRepository.findOneBy).not.toHaveBeenCalled();
  });
});
