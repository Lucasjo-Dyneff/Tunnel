import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { ExternalApiExceptionFilter } from './external-api/index.js';
import type { Env } from './config/env.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  app.enableCors({ origin: config.get('CORS_ORIGINS', { infer: true }) });
  app.enableShutdownHooks();
  // Échec d'une API externe → 502 explicite + détails dans les logs
  app.useGlobalFilters(new ExternalApiExceptionFilter());

  await app.listen(config.get('API_PORT', { infer: true }));
}
await bootstrap();
