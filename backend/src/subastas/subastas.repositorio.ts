import { Injectable } from '@nestjs/common';
import { PoolClient } from 'pg';
import { DbService } from '../infraestructura/db.service';
import { EstadoSubasta, montoMinimo } from '../dominio/reglas-subasta';

export interface Subasta {
  id: number;
  titulo: string;
  descripcion: string | null;
  vendedorId: number;
  vendedor: string;
  precioBase: number;
  incrementoMinimo: number;
  precioActual: number;
  montoMinimo: number;
  estado: EstadoSubasta;
  fechaInicio: string;
  fechaFin: string;
  fechaCierre: string | null;
  ganadorId: number | null;
  ganador: string | null;
  version: number;
}

const SELECT_SUBASTA = `
  SELECT s.*, v.nombre AS vendedor_nombre, g.nombre AS ganador_nombre
  FROM subastas s
  JOIN usuarios v ON v.id = s.vendedor_id
  LEFT JOIN usuarios g ON g.id = s.ganador_id`;

export function aSubasta(r: any): Subasta {
  const s = {
    id: r.id,
    titulo: r.titulo,
    descripcion: r.descripcion,
    vendedorId: r.vendedor_id,
    vendedor: r.vendedor_nombre,
    precioBase: Number(r.precio_base),
    incrementoMinimo: Number(r.incremento_minimo),
    precioActual: Number(r.precio_actual),
    estado: r.estado,
    fechaInicio: new Date(r.fecha_inicio).toISOString(),
    fechaFin: new Date(r.fecha_fin).toISOString(),
    fechaCierre: r.fecha_cierre ? new Date(r.fecha_cierre).toISOString() : null,
    ganadorId: r.ganador_id,
    ganador: r.ganador_nombre ?? null,
    version: r.version,
  };
  return { ...s, montoMinimo: montoMinimo(s) };
}

export function aPuja(r: any) {
  return {
    id: Number(r.id),
    monto: Number(r.monto),
    fecha: new Date(r.fecha).toISOString(),
    postorId: r.postor_id,
    postor: r.postor_nombre,
    estado: r.estado,
    motivo: r.motivo,
  };
}

/** Repositorio de las entidades Subasta y Puja. */
@Injectable()
export class SubastasRepositorio {
  constructor(private readonly db: DbService) {}

  async listar(): Promise<Subasta[]> {
    const filas = await this.db.query(
      `${SELECT_SUBASTA}
       ORDER BY (s.estado = 'ACTIVA') DESC, s.fecha_fin ASC
       LIMIT 100`,
    );
    return filas.map(aSubasta);
  }

  async obtener(id: number): Promise<Subasta | undefined> {
    const filas = await this.db.query(`${SELECT_SUBASTA} WHERE s.id = $1`, [id]);
    return filas[0] ? aSubasta(filas[0]) : undefined;
  }

  /** Últimas pujas aceptadas (para la sala en vivo). */
  async pujasAceptadas(subastaId: number, limite = 20) {
    const filas = await this.db.query(
      `SELECT p.*, u.nombre AS postor_nombre FROM pujas p JOIN usuarios u ON u.id = p.postor_id
       WHERE p.subasta_id = $1 AND p.estado = 'ACEPTADA'
       ORDER BY p.id DESC LIMIT $2`,
      [subastaId, limite],
    );
    return filas.map(aPuja);
  }

  /** Historial completo de auditoría (aceptadas y rechazadas, en orden de llegada). */
  async historial(subastaId: number) {
    const filas = await this.db.query(
      `SELECT p.*, u.nombre AS postor_nombre FROM pujas p JOIN usuarios u ON u.id = p.postor_id
       WHERE p.subasta_id = $1 ORDER BY p.id ASC`,
      [subastaId],
    );
    return filas.map(aPuja);
  }

  async crear(
    vendedorId: number,
    d: { titulo: string; descripcion?: string; precioBase: number; incrementoMinimo: number; inicio: Date; fin: Date; estado: EstadoSubasta },
  ): Promise<number> {
    const filas = await this.db.query<{ id: number }>(
      `INSERT INTO subastas (vendedor_id, titulo, descripcion, precio_base, incremento_minimo,
                             precio_actual, estado, fecha_inicio, fecha_fin)
       VALUES ($1, $2, $3, $4, $5, $4, $6, $7, $8) RETURNING id`,
      [vendedorId, d.titulo, d.descripcion ?? null, d.precioBase, d.incrementoMinimo, d.estado, d.inicio, d.fin],
    );
    return filas[0].id;
  }

  /** Lee la subasta BLOQUEANDO su fila hasta el fin de la transacción (exclusión mutua, D3). */
  async obtenerParaActualizar(c: PoolClient, id: number) {
    const { rows } = await c.query(`SELECT * FROM subastas WHERE id = $1 FOR UPDATE`, [id]);
    return rows[0];
  }
}
