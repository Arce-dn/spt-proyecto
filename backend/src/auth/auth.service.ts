import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { RegistroDto, LoginDto } from './auth.dto';
import { Rol, UsuarioFila, UsuariosRepositorio } from './usuarios.repositorio';

/** Datos del usuario autenticado que viajan dentro del JWT. */
export interface UsuarioToken {
  id: number;
  nombre: string;
  rol: Rol;
}

/** Componente "Autenticación y Usuarios" (decisión D6: JWT de vida corta). */
@Injectable()
export class AuthService {
  constructor(
    private readonly usuarios: UsuariosRepositorio,
    private readonly jwt: JwtService,
  ) {}

  async registrar(dto: RegistroDto) {
    const hash = await bcrypt.hash(dto.password, 10);
    const u = await this.usuarios.crear(dto.nombre, dto.email, hash, dto.rol);
    if (!u) throw new ConflictException('El correo ya está registrado');
    return this.emitirSesion(u);
  }

  async iniciarSesion(dto: LoginDto) {
    const u = await this.usuarios.buscarPorEmail(dto.email);
    if (!u || !(await bcrypt.compare(dto.password, u.password_hash))) {
      throw new UnauthorizedException('Credenciales incorrectas');
    }
    return this.emitirSesion(u);
  }

  /** Valida un token (REST o handshake WebSocket). Devuelve null si no es válido. */
  verificar(token: string | undefined): UsuarioToken | null {
    if (!token) return null;
    try {
      const p = this.jwt.verify(token);
      return { id: Number(p.sub), nombre: p.nombre, rol: p.rol };
    } catch {
      return null;
    }
  }

  private emitirSesion(u: UsuarioFila) {
    const token = this.jwt.sign({ sub: u.id, nombre: u.nombre, rol: u.rol });
    return { token, usuario: { id: u.id, nombre: u.nombre, email: u.email, rol: u.rol } };
  }
}
