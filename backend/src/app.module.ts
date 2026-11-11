import { Controller, Get, Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { InfraestructuraModule } from './infraestructura/infraestructura.module';
import { AuthModule } from './auth/auth.module';
import { SubastasModule } from './subastas/subastas.module';
import { PujasModule } from './pujas/pujas.module';
import { TiempoRealModule } from './tiempo-real/tiempo-real.module';
import { CierreModule } from './cierre/cierre.module';
import { NotificacionesModule } from './notificaciones/notificaciones.module';

@Controller('salud')
export class SaludController {
  /** Verificación rápida: qué réplica respondió y la hora oficial del servidor. */
  @Get()
  salud() {
    return { ok: true, instancia: process.env.INSTANCIA ?? 'local', horaServidor: new Date().toISOString() };
  }
}

/** Monolito modular (decisión D1): un único desplegable con módulos de fronteras claras. */
@Module({
  imports: [
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    InfraestructuraModule,
    AuthModule,
    SubastasModule,
    PujasModule,
    TiempoRealModule,
    CierreModule,
    NotificacionesModule,
  ],
  controllers: [SaludController],
})
export class AppModule {}
