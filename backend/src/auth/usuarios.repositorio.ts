import { Injectable } from '@nestjs/common';
import { DbService } from '../infraestructura/db.service';

export type Rol = 'POSTOR' | 'VENDEDOR' | 'ADMIN';

export interface UsuarioFila {
  id: number;
  nombre: string;
  email: string;
  password_hash: string;
  rol: Rol;
}

/** Patrón Repositorio: oculta el SQL de la entidad Usuario. */
@Injectable()
export class UsuariosRepositorio {
  constructor(private readonly db: DbService) {}

  async buscarPorEmail(email: string): Promise<UsuarioFila | undefined> {
    const filas = await this.db.query<UsuarioFila>('SELECT * FROM usuarios WHERE email = $1', [email.toLowerCase()]);
    return filas[0];
  }

  /** Devuelve undefined si el correo ya existe (ON CONFLICT DO NOTHING). */
  async crear(nombre: string, email: string, hash: string, rol: Rol): Promise<UsuarioFila | undefined> {
    const filas = await this.db.query<UsuarioFila>(
      `INSERT INTO usuarios (nombre, email, password_hash, rol)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO NOTHING
       RETURNING *`,
      [nombre, email.toLowerCase(), hash, rol],
    );
    return filas[0];
  }
}
