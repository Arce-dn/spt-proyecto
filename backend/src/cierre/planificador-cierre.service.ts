import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DbService } from '../infraestructura/db.service';
import { EVENTOS, SubastaCerradaEvento } from '../infraestructura/eventos';
import { estadoDeCierre } from '../dominio/reglas-subasta';

/**
 * PLANIFICADOR DE CIERRE (decisión D5, ASR-5).
 * Cada segundo consulta la base de datos: no usa temporizadores en memoria,
 * por lo que sobrevive a reinicios. Con varias réplicas, FOR UPDATE SKIP LOCKED
 * garantiza que cada subasta la cierre UNA sola instancia, UNA sola vez.
 */
@Injectable()
export class PlanificadorCierreService {
  private readonly log = new Logger('PlanificadorCierre');
  private ejecutando = false;

  constructor(
    private readonly db: DbService,
    private readonly eventos: EventEmitter2,
  ) {}

  @Interval(1000)
  async ciclo(): Promise<void> {
    if (this.ejecutando) return; // evita solapamiento si un ciclo tarda más de 1 s
    this.ejecutando = true;
    try {
      await this.activarProgramadas();
      await this.cerrarVencidas();
    } catch (e) {
      this.log.error(`Ciclo fallido: ${e.message}`);
    } finally {
      this.ejecutando = false;
    }
  }

  private async activarProgramadas(): Promise<void> {
    const filas = await this.db.query<{ id: number }>(
      `UPDATE subastas SET estado = 'ACTIVA', version = version + 1
       WHERE estado = 'PROGRAMADA' AND fecha_inicio <= now() RETURNING id`,
    );
    for (const f of filas) this.eventos.emit(EVENTOS.SUBASTA_ACTIVADA, { subastaId: f.id });
  }

  private async cerrarVencidas(): Promise<void> {
    const cerradas: SubastaCerradaEvento[] = await this.db.transaccion(async (c) => {
      const { rows } = await c.query(
        `SELECT s.id, s.titulo, s.vendedor_id, s.ganador_id, s.precio_actual, g.nombre AS ganador_nombre
         FROM subastas s LEFT JOIN usuarios g ON g.id = s.ganador_id
         WHERE s.estado = 'ACTIVA' AND s.fecha_fin <= now()
         ORDER BY s.fecha_fin
         LIMIT 50
         FOR UPDATE OF s SKIP LOCKED`,
      );
      const resultado: SubastaCerradaEvento[] = [];
      for (const r of rows) {
        const estado = estadoDeCierre(r.ganador_id) as 'ADJUDICADA' | 'DESIERTA';
        const act = await c.query(
          `UPDATE subastas SET estado = $2, fecha_cierre = now(), version = version + 1
           WHERE id = $1 AND estado = 'ACTIVA' RETURNING fecha_cierre`,
          [r.id, estado],
        );
        if (act.rowCount === 1) {
          resultado.push({
            subastaId: r.id,
            titulo: r.titulo,
            estado,
            vendedorId: r.vendedor_id,
            ganadorId: r.ganador_id,
            ganador: r.ganador_nombre,
            precioFinal: Number(r.precio_actual),
            fechaCierre: new Date(act.rows[0].fecha_cierre).toISOString(),
          });
        }
      }
      return resultado;
    });

    for (const e of cerradas) {
      this.log.log(`Subasta ${e.subastaId} cerrada: ${e.estado}${e.ganador ? ` (ganador: ${e.ganador})` : ''}`);
      this.eventos.emit(EVENTOS.SUBASTA_CERRADA, e);
    }
  }
}
