import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService, UsuarioToken } from './auth.service';
import { Rol } from './usuarios.repositorio';

/** Rechaza con 401 las peticiones sin token válido (ASR-4). */
@Injectable()
export class JwtGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();
    const [tipo, token] = String(req.headers.authorization ?? '').split(' ');
    const usuario = tipo === 'Bearer' ? this.auth.verificar(token) : null;
    if (!usuario) throw new UnauthorizedException('Token ausente o inválido');
    req.usuario = usuario;
    return true;
  }
}

export const Roles = (...roles: Rol[]) => SetMetadata('roles', roles);

/** Rechaza con 403 a los usuarios cuyo rol no está permitido (ASR-4). */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.get<Rol[]>('roles', ctx.getHandler());
    if (!roles || roles.length === 0) return true;
    const usuario: UsuarioToken = ctx.switchToHttp().getRequest().usuario;
    if (!usuario || !roles.includes(usuario.rol)) {
      throw new ForbiddenException('No tiene permiso para esta operación');
    }
    return true;
  }
}

/** Inyecta el usuario autenticado en un parámetro del controlador. */
export const UsuarioActual = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): UsuarioToken => ctx.switchToHttp().getRequest().usuario,
);
