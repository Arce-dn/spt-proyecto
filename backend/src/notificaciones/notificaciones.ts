import {
  Controller, Get, HttpCode, Inject, Injectable, Logger, Module, Param, ParseIntPipe, Patch, UseGuards,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { AutenticacionModule, JwtGuard, UsuarioActual, UsuarioToken } from '../autenticacion/autenticacion';
import { Notificacion, Usuario } from '../infraestructura/entidades';
import { EVENTO_NOTIFICACION, NotificacionEvento } from '../infraestructura/eventos';

export enum TipoNotificacion {
  PUJA_SUPERADA = 'PUJA_SUPERADA',
  SUBASTA_GANADA = 'SUBASTA_GANADA',
  SUBASTA_VENDIDA = 'SUBASTA_VENDIDA',
  SUBASTA_DESIERTA = 'SUBASTA_DESIERTA',
  SUBASTA_CANCELADA = 'SUBASTA_CANCELADA',
}

/**
 * Patrón Adaptador: cada canal de notificación implementa esta interfaz.
 * Agregar un canal nuevo (p. ej. SMS) solo requiere otra implementación registrada
 * en CANALES_NOTIFICACION; el Motor de Pujas no cambia (ASR-6).
 */
export interface CanalNotificacion {
  readonly nombre: string;
  enviar(n: NotificacionEvento): Promise<void>;
}
export const CANALES_NOTIFICACION = 'CANALES_NOTIFICACION';

@Injectable()
export class CanalEnAplicacion implements CanalNotificacion {
  readonly nombre = 'en-aplicacion';
  constructor(private readonly eventos: EventEmitter2) {}
  async enviar(n: NotificacionEvento) {
    this.eventos.emit(EVENTO_NOTIFICACION, n);
  }
}

@Injectable()
export class CanalCorreoSimulado implements CanalNotificacion {
  readonly nombre = 'correo-simulado';
  private readonly log = new Logger('CanalCorreo');
  constructor(@InjectRepository(Usuario) private readonly usuarios: Repository<Usuario>) {}
  async enviar(n: NotificacionEvento) {
    if (process.env.NOTIFICAR_CORREO !== 'true') return;
    const u = await this.usuarios.findOne({ where: { id: n.usuarioId } });
    this.log.log(`[simulado] Para: ${u?.correo} | ${n.tipo} | ${n.mensaje}`);
  }
}

@Injectable()
export class NotificacionesService {
  private readonly log = new Logger('Notificaciones');
  constructor(
    @InjectRepository(Notificacion) private readonly repo: Repository<Notificacion>,
    @Inject(CANALES_NOTIFICACION) private readonly canales: CanalNotificacion[],
  ) {}

  /** Persiste la notificación dentro de la transacción del llamador. */
  registrar(m: EntityManager, usuarioId: number, tipo: TipoNotificacion, mensaje: string, subastaId: number | null) {
    return m.save(Notificacion, m.create(Notificacion, { usuarioId, tipo, mensaje, subastaId, leida: false }));
  }

  /** Difunde por todos los canales; se invoca después del commit. */
  async publicar(lista: Notificacion[]) {
    for (const n of lista) {
      const ev: NotificacionEvento = {
        id: n.id, usuarioId: n.usuarioId, tipo: n.tipo, mensaje: n.mensaje,
        subastaId: n.subastaId, creadoEn: n.creadoEn.toISOString(),
      };
      for (const c of this.canales) {
        c.enviar(ev).catch((e) => this.log.warn(`Canal ${c.nombre} falló: ${e}`));
      }
    }
  }

  listar(usuarioId: number) {
    return this.repo.find({ where: { usuarioId }, order: { creadoEn: 'DESC' }, take: 50 });
  }

  async marcarLeida(usuarioId: number, id: number) {
    await this.repo.update({ id, usuarioId }, { leida: true });
  }

  async marcarTodas(usuarioId: number) {
    await this.repo.update({ usuarioId, leida: false }, { leida: true });
  }
}

@Controller('notificaciones')
@UseGuards(JwtGuard)
export class NotificacionesController {
  constructor(private readonly svc: NotificacionesService) {}

  @Get()
  listar(@UsuarioActual() u: UsuarioToken) {
    return this.svc.listar(u.id);
  }

  @Patch('leidas')
  @HttpCode(204)
  async todas(@UsuarioActual() u: UsuarioToken) {
    await this.svc.marcarTodas(u.id);
  }

  @Patch(':id/leida')
  @HttpCode(204)
  async leida(@UsuarioActual() u: UsuarioToken, @Param('id', ParseIntPipe) id: number) {
    await this.svc.marcarLeida(u.id, id);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Notificacion, Usuario]), AutenticacionModule],
  controllers: [NotificacionesController],
  providers: [
    NotificacionesService,
    CanalEnAplicacion,
    CanalCorreoSimulado,
    {
      provide: CANALES_NOTIFICACION,
      useFactory: (app: CanalEnAplicacion, correo: CanalCorreoSimulado) => [app, correo],
      inject: [CanalEnAplicacion, CanalCorreoSimulado],
    },
  ],
  exports: [NotificacionesService],
})
export class NotificacionesModule {}
