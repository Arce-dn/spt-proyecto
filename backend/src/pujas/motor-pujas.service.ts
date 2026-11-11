import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DbService } from '../infraestructura/db.service';
import { EVENTOS, PujaAceptadaEvento } from '../infraestructura/eventos';
import { MotivoRechazo, montoMinimo, validarPuja } from '../dominio/reglas-subasta';
import { SubastasRepositorio } from '../subastas/subastas.repositorio';
import { UsuarioToken } from '../auth/auth.service';

export type ResultadoPuja =
  | { aceptada: true; puja: PujaAceptadaEvento['puja']; precioActual: number; montoMinimo: number; version: number }
  | { aceptada: false; motivo: MotivoRechazo; mensaje: string; montoMinimo?: number };

/**
 * MOTOR DE PUJAS — componente crítico (ASR-2, decisión D3).
 *
 * Flujo (Documento de arquitectura, figura 4, pasos 3–4):
 *   BEGIN
 *   SELECT ... FROM subastas WHERE id = ? FOR UPDATE   <- bloquea SOLO esta subasta
 *   validar invariantes del dominio
 *   INSERT INTO pujas (ACEPTADA | RECHAZADA con motivo)
 *   UPDATE subastas SET precio_actual, ganador_id, version = version + 1
 *   COMMIT
 *   publicar evento "puja.aceptada"  (después del COMMIT: nunca se difunde algo no confirmado)
 *
 * Como el bloqueo de fila serializa las pujas del MISMO bien, se obtiene un orden total
 * por subasta; pujas sobre subastas distintas se procesan en paralelo.
 */
@Injectable()
export class MotorPujasService {
  private readonly log = new Logger('MotorPujas');

  constructor(
    private readonly db: DbService,
    private readonly subastas: SubastasRepositorio,
    private readonly eventos: EventEmitter2,
  ) {}

  async pujar(subastaId: number, postor: UsuarioToken, montoEntrada: unknown): Promise<ResultadoPuja> {
    const monto = Number(montoEntrada);

    const { resultado, evento } = await this.db.transaccion(async (c) => {
      const fila = await this.subastas.obtenerParaActualizar(c, subastaId);
      if (!fila) throw new NotFoundException('Subasta no encontrada');

      const s = {
        estado: fila.estado,
        vendedorId: fila.vendedor_id,
        precioActual: Number(fila.precio_actual),
        incrementoMinimo: Number(fila.incremento_minimo),
        ganadorId: fila.ganador_id,
        fechaFin: new Date(fila.fecha_fin),
      };
      // La hora oficial es la del servidor (C3 Equidad).
      const v = validarPuja(s, postor.id, monto, new Date());

      if (v.ok === false) {
        // Las pujas rechazadas también se registran, con su motivo, para auditoría.
        await c.query(
          `INSERT INTO pujas (subasta_id, postor_id, monto, estado, motivo) VALUES ($1, $2, $3, 'RECHAZADA', $4)`,
          [subastaId, postor.id, Number.isFinite(monto) ? Math.min(Math.abs(monto), 9_999_999_999) : 0, v.motivo],
        );
        return {
          resultado: { aceptada: false, motivo: v.motivo, mensaje: v.mensaje, montoMinimo: montoMinimo(s) } as ResultadoPuja,
          evento: null,
        };
      }

      const { rows } = await c.query(
        `INSERT INTO pujas (subasta_id, postor_id, monto, estado) VALUES ($1, $2, $3, 'ACEPTADA')
         RETURNING id, fecha`,
        [subastaId, postor.id, monto],
      );
      const act = await c.query(
        `UPDATE subastas SET precio_actual = $2, ganador_id = $3, version = version + 1
         WHERE id = $1 RETURNING version`,
        [subastaId, monto, postor.id],
      );

      const puja = { id: Number(rows[0].id), monto, fecha: new Date(rows[0].fecha).toISOString(), postorId: postor.id, postor: postor.nombre };
      const nuevoMinimo = montoMinimo({ precioActual: monto, incrementoMinimo: s.incrementoMinimo, ganadorId: postor.id });
      const evento: PujaAceptadaEvento = {
        subastaId,
        titulo: fila.titulo,
        vendedorId: fila.vendedor_id,
        puja,
        precioActual: monto,
        montoMinimo: nuevoMinimo,
        ganadorId: postor.id,
        ganador: postor.nombre,
        anteriorGanadorId: s.ganadorId,
        version: act.rows[0].version,
      };
      return {
        resultado: { aceptada: true, puja, precioActual: monto, montoMinimo: nuevoMinimo, version: evento.version } as ResultadoPuja,
        evento,
      };
    });

    if (evento) {
      // Publicación DESPUÉS del COMMIT. Gateway y Notificaciones están suscritos.
      this.eventos.emit(EVENTOS.PUJA_ACEPTADA, evento);
      this.log.debug(`Subasta ${subastaId}: puja ${evento.puja.id} aceptada por ${monto}`);
    }
    return resultado;
  }
}
