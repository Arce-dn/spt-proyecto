import {
  Body, CanActivate, ConflictException, Controller, createParamDecorator, ExecutionContext, ForbiddenException, Get,
  HttpCode, Injectable, Module, Post, SetMetadata, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { IsEmail, IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { Repository } from 'typeorm';
import { Rol } from '../dominio/reglas-subasta';
import { Usuario } from '../infraestructura/entidades';

export interface UsuarioToken { id: number; nombre: string; rol: Rol }

// ---------- DTO ----------
export class RegistroDto {
  @IsString() @MinLength(3) @MaxLength(120) nombre!: string;
  @IsEmail() @MaxLength(160) correo!: string;
  @IsString() @MinLength(8) @MaxLength(72) contrasena!: string;
  @IsIn([Rol.POSTOR, Rol.VENDEDOR]) rol!: Rol;
}

export class LoginDto {
  @IsEmail() correo!: string;
  @IsString() @MinLength(1) contrasena!: string;
}

// ---------- Servicio ----------
@Injectable()
export class AutenticacionService {
  constructor(
    @InjectRepository(Usuario) private readonly usuarios: Repository<Usuario>,
    private readonly jwt: JwtService,
  ) {}

  async registrar(dto: RegistroDto) {
    const correo = dto.correo.trim().toLowerCase();
    if (await this.usuarios.findOne({ where: { correo } })) {
      throw new ConflictException('El correo ya está registrado.');
    }
    const usuario = this.usuarios.create({
      nombre: dto.nombre.trim(),
      correo,
      rol: dto.rol,
      hashContrasena: await bcrypt.hash(dto.contrasena, 10),
    });
    const guardado = await this.usuarios.save(usuario);
    return this.emitirSesion(guardado);
  }

  async iniciarSesion(dto: LoginDto) {
    const usuario = await this.usuarios
      .createQueryBuilder('u')
      .addSelect('u.hashContrasena')
      .where('u.correo = :correo', { correo: dto.correo.trim().toLowerCase() })
      .getOne();
    if (!usuario || !(await bcrypt.compare(dto.contrasena, usuario.hashContrasena))) {
      throw new UnauthorizedException('Credenciales inválidas.');
    }
    return this.emitirSesion(usuario);
  }

  verificar(token: string): UsuarioToken {
    const p = this.jwt.verify<{ sub: number; nombre: string; rol: Rol }>(token);
    return { id: p.sub, nombre: p.nombre, rol: p.rol };
  }

  private emitirSesion(u: Usuario) {
    const token = this.jwt.sign({ sub: u.id, nombre: u.nombre, rol: u.rol });
    return { token, usuario: { id: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol } };
  }
}

// ---------- Guardas y decoradores ----------
export const ROLES_KEY = 'roles';
export const Roles = (...roles: Rol[]) => SetMetadata(ROLES_KEY, roles);

export const UsuarioActual = createParamDecorator((_: unknown, ctx: ExecutionContext): UsuarioToken => {
  return ctx.switchToHttp().getRequest().usuario;
});

function extraerToken(cabecera?: string): string | null {
  if (!cabecera) return null;
  const [tipo, valor] = cabecera.split(' ');
  return tipo === 'Bearer' && valor ? valor : null;
}

/** Exige un JWT válido (401) y, si el handler declara @Roles, un rol autorizado (403). */
@Injectable()
export class JwtGuard implements CanActivate {
  constructor(private readonly auth: AutenticacionService, private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();
    const token = extraerToken(req.headers['authorization']);
    if (!token) throw new UnauthorizedException('Se requiere autenticación.');
    try {
      req.usuario = this.auth.verificar(token);
    } catch {
      throw new UnauthorizedException('Token inválido o expirado.');
    }
    const roles = this.reflector.getAllAndOverride<Rol[]>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (roles && roles.length && !roles.includes(req.usuario.rol)) {
      throw new ForbiddenException('No tiene permiso para esta operación.');
    }
    return true;
  }
}

// ---------- Controlador ----------
@Controller('auth')
export class AutenticacionController {
  constructor(private readonly auth: AutenticacionService) {}

  @Post('registro')
  registrar(@Body() dto: RegistroDto) {
    return this.auth.registrar(dto);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.auth.iniciarSesion(dto);
  }

  @Get('perfil')
  @UseGuards(JwtGuard)
  perfil(@UsuarioActual() u: UsuarioToken) {
    return u;
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([Usuario]),
    JwtModule.register({
      secret: process.env.JWT_SECRETO || 'spt-secreto-de-desarrollo',
      signOptions: { expiresIn: (process.env.JWT_EXPIRACION || '2h') as any },
    }),
  ],
  controllers: [AutenticacionController],
  providers: [AutenticacionService, JwtGuard],
  exports: [AutenticacionService, JwtGuard],
})
export class AutenticacionModule {}
