import 'reflect-metadata';
import { Logger, Module, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AutenticacionModule } from './autenticacion/autenticacion';
import { ENTIDADES } from './infraestructura/entidades';
import { NotificacionesModule } from './notificaciones/notificaciones';
import { SubastasModule } from './subastas/subastas';
import { RedisIoAdapter, TiempoRealModule } from './tiempo-real/tiempo-real';

@Module({
  imports: [
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    TypeOrmModule.forRoot({
      type: 'postgres',
      url: process.env.DATABASE_URL || 'postgres://spt:spt@localhost:5432/spt',
      entities: ENTIDADES,
      synchronize: false, // el esquema lo crea db/01-esquema.sql
      extra: { max: Number(process.env.DB_POOL || 20) },
      retryAttempts: 20,
      retryDelay: 2000,
    }),
    AutenticacionModule,
    NotificacionesModule,
    SubastasModule,
    TiempoRealModule,
  ],
})
class AppModule {}

async function iniciar() {
  const app = await NestFactory.create(AppModule, { cors: { origin: true, credentials: true } });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  app.enableShutdownHooks();

  if (process.env.REDIS_URL) {
    const adaptador = new RedisIoAdapter(app);
    await adaptador.conectar(process.env.REDIS_URL);
    app.useWebSocketAdapter(adaptador);
  }

  const puerto = Number(process.env.PUERTO || 3000);
  await app.listen(puerto, '0.0.0.0');
  Logger.log(`SPT API (${process.env.INSTANCIA || 'local'}) escuchando en :${puerto}`, 'Main');
}

iniciar();
