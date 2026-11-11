import { Controller, Get, Module, UseGuards } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { JwtGuard, UsuarioActual } from '../auth/guardas';
import { UsuarioToken } from '../auth/auth.service';
import { CANALES_NOTIFICACION, CanalAplicacion, CanalCorreoSimulado } from './canales';
import { NotificacionesService } from './notificaciones.service';

@Controller('notificaciones')
export class NotificacionesController {
  constructor(private readonly notificaciones: NotificacionesService) {}

  @Get()
  @UseGuards(JwtGuard)
  listar(@UsuarioActual() u: UsuarioToken) {
    return this.notificaciones.listar(u.id);
  }
}

@Module({
  imports: [AuthModule],
  controllers: [NotificacionesController],
  providers: [
    NotificacionesService,
    CanalAplicacion,
    CanalCorreoSimulado,
    // Registro de canales: agregar un canal = agregarlo a esta lista (ASR-6).
    {
      provide: CANALES_NOTIFICACION,
      useFactory: (app: CanalAplicacion, correo: CanalCorreoSimulado) => [app, correo],
      inject: [CanalAplicacion, CanalCorreoSimulado],
    },
  ],
})
export class NotificacionesModule {}
