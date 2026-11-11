import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { RedisIoAdapter } from './infraestructura/redis-io.adapter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.enableCors();
  // Validación de entradas (DTO): rechaza datos inválidos antes del dominio (ASR-4).
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  if (process.env.REDIS_URL) {
    const adaptador = new RedisIoAdapter(app);
    await adaptador.conectar(process.env.REDIS_URL);
    app.useWebSocketAdapter(adaptador);
  }

  app.enableShutdownHooks();
  const puerto = Number(process.env.PORT ?? 3000);
  await app.listen(puerto);
  Logger.log(`SPT escuchando en :${puerto} (instancia ${process.env.INSTANCIA ?? 'local'})`, 'Bootstrap');
}

bootstrap();
