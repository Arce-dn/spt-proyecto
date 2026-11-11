import { Inject, Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DbService } from '../infraestructura/db.service';
import { EVENTOS, PujaAceptadaEvento, SubastaCerradaEvento } from '../infraestructura/eventos';
import { CANALES_NOTIFICACION, CanalNotificacion, Notificacion } from './canales';

/** Componente "Notificaciones": decide QUÉ avisar; los canales deciden CÓMO. */
@Injectable()
export class NotificacionesService {
  private readonly log = new Logger('Notificaciones');

  constructor(
    @Inject(CANALES_NOTIFICACION) private readonly canales: CanalNotificacion[],
    private readonly db: DbService,
  ) {}

  /** Aviso al postor superado (CU-03, paso 7 del flujo de puja). */
  @OnEvent(EVENTOS.PUJA_ACEPTADA, { async: true })
  async alSuperarPuja(e: PujaAceptadaEvento): Promise<void> {
    if (e.anteriorGanadorId && e.anteriorGanadorId !== e.ganadorId) {
      await this.notificar({
        usuarioId: e.anteriorGanadorId,
        tipo: 'SUPERADO',
        mensaje: `Su puja en "${e.titulo}" fue superada. Nuevo precio: $${e.precioActual.toFixed(2)}`,
        datos: { subastaId: e.subastaId, precioActual: e.precioActual },
      });
    }
  }

  /** Avisos de cierre al ganador y al vendedor (CU-04). */
  @OnEvent(EVENTOS.SUBASTA_CERRADA, { async: true })
  async alCerrar(e: SubastaCerradaEvento): Promise<void> {
    if (e.ganadorId) {
      await this.notificar({
        usuarioId: e.ganadorId,
        tipo: 'GANADOR',
        mensaje: `¡Ganó la subasta "${e.titulo}" por $${e.precioFinal.toFixed(2)}!`,
        datos: { subastaId: e.subastaId },
      });
    }
    await this.notificar({
      usuarioId: e.vendedorId,
      tipo: 'SUBASTA_CERRADA',
      mensaje:
        e.estado === 'ADJUDICADA'
          ? `Su subasta "${e.titulo}" se adjudicó a ${e.ganador} por $${e.precioFinal.toFixed(2)}`
          : `Su subasta "${e.titulo}" cerró sin pujas (desierta)`,
      datos: { subastaId: e.subastaId, estado: e.estado },
    });
  }

  listar(usuarioId: number) {
    return this.db.query(
      `SELECT id, tipo, mensaje, datos, leida, fecha FROM notificaciones
       WHERE usuario_id = $1 ORDER BY id DESC LIMIT 20`,
      [usuarioId],
    );
  }

  private async notificar(n: Notificacion): Promise<void> {
    for (const canal of this.canales) {
      try {
        await canal.enviar(n);
      } catch (err) {
        // La falla de un canal no afecta a los demás ni al motor de pujas.
        this.log.error(`Canal ${canal.nombre} falló: ${err.message}`);
      }
    }
  }
}
