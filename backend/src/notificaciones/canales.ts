import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DbService } from '../infraestructura/db.service';
import { EVENTOS } from '../infraestructura/eventos';

export interface Notificacion {
  usuarioId: number;
  tipo: 'SUPERADO' | 'GANADOR' | 'SUBASTA_CERRADA';
  mensaje: string;
  datos?: Record<string, unknown>;
}

/**
 * Puerto de salida para notificaciones (patrón Adaptador, ASR-6).
 * Para agregar un canal nuevo (SMS, push, correo real) basta con crear otra
 * clase que implemente esta interfaz y registrarla en NotificacionesModule.
 * El Motor de Pujas NO cambia.
 */
export interface CanalNotificacion {
  readonly nombre: string;
  enviar(n: Notificacion): Promise<void>;
}

export const CANALES_NOTIFICACION = 'CANALES_NOTIFICACION';

/** Canal dentro de la aplicación: persiste y entrega en vivo por WebSocket. */
@Injectable()
export class CanalAplicacion implements CanalNotificacion {
  readonly nombre = 'aplicacion';
  constructor(
    private readonly db: DbService,
    private readonly eventos: EventEmitter2,
  ) {}

  async enviar(n: Notificacion): Promise<void> {
    const filas = await this.db.query(
      `INSERT INTO notificaciones (usuario_id, tipo, mensaje, datos) VALUES ($1, $2, $3, $4)
       RETURNING id, tipo, mensaje, datos, leida, fecha`,
      [n.usuarioId, n.tipo, n.mensaje, JSON.stringify(n.datos ?? {})],
    );
    this.eventos.emit(EVENTOS.NOTIFICACION_CREADA, { usuarioId: n.usuarioId, notificacion: filas[0] });
  }
}

/** Canal de correo SIMULADO para el prototipo: solo escribe en el log. */
@Injectable()
export class CanalCorreoSimulado implements CanalNotificacion {
  readonly nombre = 'correo-simulado';
  private readonly log = new Logger('CorreoSimulado');

  async enviar(n: Notificacion): Promise<void> {
    this.log.log(`[correo] usuario ${n.usuarioId} <- ${n.mensaje}`);
  }
}
