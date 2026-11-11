import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { DbService } from '../infraestructura/db.service';

/**
 * Datos de demostración para el Hito 1. Usuarios con contraseña "spt12345":
 *   vendedor@spt.test (VENDEDOR), postor1..3@spt.test (POSTOR).
 * Se ejecuta en ambas réplicas, pero el bloqueo consultivo evita duplicados.
 */
@Injectable()
export class SemillaService implements OnApplicationBootstrap {
  private readonly log = new Logger('Semilla');
  constructor(private readonly db: DbService) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.SEMILLA === 'no') return;
    const hash = await bcrypt.hash('spt12345', 10);
    await this.db.transaccion(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(4211)');
      const usuarios: [string, string, string][] = [
        ['Vendedor Demo', 'vendedor@spt.test', 'VENDEDOR'],
        ['Postor Uno', 'postor1@spt.test', 'POSTOR'],
        ['Postor Dos', 'postor2@spt.test', 'POSTOR'],
        ['Postor Tres', 'postor3@spt.test', 'POSTOR'],
      ];
      for (const [nombre, email, rol] of usuarios) {
        await c.query(
          `INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES ($1,$2,$3,$4)
           ON CONFLICT (email) DO NOTHING`,
          [nombre, email, hash, rol],
        );
      }
      const { rows } = await c.query(`SELECT count(*)::int AS n FROM subastas`);
      if (rows[0].n === 0) {
        await c.query(
          `INSERT INTO subastas (vendedor_id, titulo, descripcion, precio_base, incremento_minimo,
                                 precio_actual, estado, fecha_inicio, fecha_fin)
           SELECT id, 'Laptop de demostración', 'Subasta creada automáticamente para el Hito 1.',
                  100, 10, 100, 'ACTIVA', now(), now() + interval '30 minutes'
           FROM usuarios WHERE email = 'vendedor@spt.test'`,
        );
        this.log.log('Subasta de demostración creada (30 minutos)');
      }
    });
  }
}
