import { Global, Logger, Module } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { redisStore } from 'cache-manager-redis-yet';

@Global()
@Module({
  imports: [
    CacheModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => {
        const logger = new Logger('RedisCache');

        const store = await redisStore({
          socket: {
            host: configService.get<string>('REDIS_HOST', 'localhost'),
            port: configService.get<number>('REDIS_PORT', 6379),
            reconnectStrategy: (retries) => {
              logger.warn(`Redis reconnection attempt #${retries}`);
              if (retries > 10) {
                return new Error('Redis connection failed');
              }
              return Math.min(retries * 100, 3000);
            },
          },
          ttl: Number(configService.get<number>('REDIS_TTL', 86400000)),
        });

        store.client.on('error', (err: Error) => {
          logger.error(`Redis Runtime Error: ${err.message}`);
        });

        return { store };
      },
    }),
  ],
  exports: [CacheModule],
})
export class RedisCacheModule {}
