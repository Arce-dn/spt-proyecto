import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool, PoolClient } from 'pg';
import { ESQUEMA_SQL } from './esquema';

/**
 * Capa de INFRAESTRUCTURA: acceso a PostgreSQL (fuente única de verdad, decisión D3).
 * Ofrece consultas simples y un ayudante de transacciones ACID.
 */
@Injectable()
export class DbService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('DbService');
  readonly pool = new Pool({
    connectionString: process.env.DATABASE_URL ?? 'postgres://spt:spt@localhost:5432/spt',
    max: Number(process.env.DB_POOL ?? 20),
  });

  async onModuleInit(): Promise<void> {
    await this.esperarConexion();
    // Bloqueo consultivo: si dos réplicas arrancan a la vez, solo una crea el esquema.
    await this.transaccion(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(4210)');
      await c.query(ESQUEMA_SQL);
    });
    this.log.log('Esquema de base de datos verificado');
  }

  private async esperarConexion(): Promise<void> {
    for (let intento = 1; intento <= 30; intento++) {
      try {
        await this.pool.query('SELECT 1');
        return;
      } catch {
        this.log.warn(`Base de datos no disponible (intento ${intento}/30)`);
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    throw new Error('No fue posible conectar con PostgreSQL');
  }

  async query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
    const r = await this.pool.query(sql, params);
    return r.rows as T[];
  }

  /** Ejecuta fn dentro de BEGIN/COMMIT; ante cualquier error hace ROLLBACK. */
  async transaccion<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      const resultado = await fn(c);
      await c.query('COMMIT');
      return resultado;
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
