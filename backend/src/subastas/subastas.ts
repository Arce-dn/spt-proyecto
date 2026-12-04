import {
  Body, Controller, ForbiddenException, Get, HttpCode, Injectable, Logger, Module, NotFoundException, Param,
  ParseIntPipe, Post, Query, UnprocessableEntityException, UseGuards, BadRequestException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Interval } from '@nestjs/schedule';
import { InjectDataSource, InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import {
  IsIn, IsISO8601, IsNumber, IsOptional, IsString, IsUrl, Max, MaxLength, Min, MinLength,
} from 'class-validator';
import { DataSource, Repository } from 'typeorm';
import { AutenticacionModule, JwtGuard, Roles, UsuarioActual, UsuarioToken } from '../autenticacion/autenticacion';
import {
  DESCRIPCION_RECHAZO, EstadoSubasta, MotivoRechazo, Rol, calcularNuevaFechaFin, evaluarPuja, pujaMinima, validarTransicion,
} from '../dominio/reglas-subasta';
import { Adjudicacion, Notificacion, Puja, Subasta, Usuario } from '../infraestructura/entidades';
import {
  EVENTO_PUJA_ACEPTADA, EVENTO_SUBASTA_ESTADO, PujaAceptadaEvento, SubastaEstadoEvento,
} from '../infraestructura/eventos';
import { NotificacionesModule, NotificacionesService, TipoNotificacion } from '../notificaciones/notificaciones';

const CATEGORIAS = ['General', 'Electrónica', 'Vehículos', 'Hogar', 'Arte', 'Coleccionables', 'Inmuebles', 'Otros'];

/** Enmascara el nombre del postor en vistas públicas (p. ej. "María" → "M***a"). */
export function enmascarar(nombre: string | undefined | null): string {
  if (!nombre) return 'Anónimo';
  const n = nombre.trim();
  if (n.length <= 2) return n[0] + '*';
  return `${n[0]}***${n[n.length - 1]}`;
}

const dinero = (v: number) => `$${v.toFixed(2)}`;

// ---------- DTO ----------
export class CrearSubastaDto {
  @IsString() @MinLength(3) @MaxLength(150) titulo!: string;
  @IsString() @MinLength(10) @MaxLength(4000) descripcion!: string;
  @IsOptional() @IsUrl({ require_protocol: true }) @MaxLength(500) imagenUrl?: string;
  @IsOptional() @IsIn(CATEGORIAS) categoria?: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(9999999999) precioBase!: number;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(9999999) incrementoMinimo!: number;
  @IsOptional() @IsISO8601() fechaInicio?: string;
  @Type(() => Number) @IsNumber() @Min(0.5) @Max(43200) duracionMinutos!: number;
}

export class PujaDto {
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(9999999999) monto!: number;
}

export interface ResultadoPuja {
  aceptada: boolean;
  motivo?: MotivoRechazo;
  mensaje: string;
  pujaId?: number;
  precioActual: number;
  pujaMinima: number;
  fechaFin: string;
}

// ---------- Gestión de subastas ----------
@Injectable()
export class SubastasService {
  constructor(
    @InjectRepository(Subasta) private readonly subastas: Repository<Subasta>,
    @InjectRepository(Puja) private readonly pujas: Repository<Puja>,
    @InjectDataSource() private readonly ds: DataSource,
    private readonly eventos: EventEmitter2,
  ) {}

  async crear(vendedor: UsuarioToken, dto: CrearSubastaDto) {
    const ahora = new Date();
    const inicio = dto.fechaInicio ? new Date(dto.fechaInicio) : ahora;
    if (inicio.getTime() < ahora.getTime() - 60_000) {
      throw new BadRequestException('La fecha de inicio no puede estar en el pasado.');
    }
    const fin = new Date(inicio.getTime() + dto.duracionMinutos * 60_000);
    const estado = inicio.getTime() <= ahora.getTime() ? EstadoSubasta.ACTIVA : EstadoSubasta.PROGRAMADA;
    const s = this.subastas.create({
      vendedorId: vendedor.id,
      titulo: dto.titulo.trim(),
      descripcion: dto.descripcion.trim(),
      imagenUrl: dto.imagenUrl ?? null,
      categoria: dto.categoria ?? 'General',
      precioBase: dto.precioBase,
      incrementoMinimo: dto.incrementoMinimo,
      precioActual: dto.precioBase,
      ganadorProvisionalId: null,
      totalPujas: 0,
      fechaInicio: inicio,
      fechaFin: fin,
      estado,
      version: 0,
    });
    const g = await this.subastas.save(s);
    return this.detalle(g.id);
  }

  async listar(filtro: { estado?: string; q?: string; categoria?: string; vendedorId?: number }) {
    const qb = this.subastas.createQueryBuilder('s')
      .leftJoinAndSelect('s.vendedor', 'v')
      .orderBy('s.fechaFin', 'ASC')
      .limit(200);
    if (filtro.estado) qb.andWhere('s.estado IN (:...estados)', { estados: filtro.estado.split(',') });
    if (filtro.categoria) qb.andWhere('s.categoria = :c', { c: filtro.categoria });
    if (filtro.vendedorId) qb.andWhere('s.vendedorId = :v', { v: filtro.vendedorId });
    if (filtro.q) qb.andWhere('(s.titulo ILIKE :q OR s.descripcion ILIKE :q)', { q: `%${filtro.q}%` });
    const prioridad: Record<string, number> = { ACTIVA: 0, PROGRAMADA: 1 };
    const lista = (await qb.getMany()).sort((a, b) => (prioridad[a.estado] ?? 2) - (prioridad[b.estado] ?? 2));
    return { horaServidor: new Date().toISOString(), subastas: lista.map((s) => this.resumen(s)) };
  }

  async detalle(id: number) {
    const s = await this.subastas.findOne({ where: { id }, relations: { vendedor: true, ganadorProvisional: true } });
    if (!s) throw new NotFoundException('Subasta no encontrada.');
    const historial = await this.historial(id);
    return { ...this.resumen(s), descripcion: s.descripcion, historial, horaServidor: new Date().toISOString() };
  }

  async historial(subastaId: number) {
    const lista = await this.pujas.find({
      where: { subastaId, estado: 'ACEPTADA' },
      relations: { postor: true },
      order: { id: 'DESC' },
      take: 50,
    });
    return lista.map((p) => ({
      id: p.id, monto: p.monto, postorId: p.postorId, postor: enmascarar(p.postor?.nombre), creadoEn: p.creadoEn,
    }));
  }

  async cancelar(usuario: UsuarioToken, id: number) {
    const resultado = await this.ds.transaction(async (m) => {
      const s = await m.findOne(Subasta, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!s) throw new NotFoundException('Subasta no encontrada.');
      if (usuario.rol !== Rol.ADMIN && s.vendedorId !== usuario.id) {
        throw new ForbiddenException('Solo el vendedor o un administrador puede cancelar la subasta.');
      }
      if (s.totalPujas > 0) throw new UnprocessableEntityException('No se puede cancelar una subasta que ya tiene pujas.');
      try {
        validarTransicion(s.estado, EstadoSubasta.CANCELADA);
      } catch {
        throw new UnprocessableEntityException(`No se puede cancelar una subasta en estado ${s.estado}.`);
      }
      s.estado = EstadoSubasta.CANCELADA;
      s.version += 1;
      return m.save(s);
    });
    const ev: SubastaEstadoEvento = {
      subastaId: resultado.id, estado: resultado.estado, precioActual: resultado.precioActual,
      ganadorId: null, ganadorNombre: null, fechaFin: resultado.fechaFin.toISOString(),
    };
    this.eventos.emit(EVENTO_SUBASTA_ESTADO, ev);
    return this.detalle(id);
  }

  resumen(s: Subasta) {
    return {
      id: s.id,
      titulo: s.titulo,
      categoria: s.categoria,
      imagenUrl: s.imagenUrl,
      vendedorId: s.vendedorId,
      vendedor: s.vendedor?.nombre ?? null,
      precioBase: s.precioBase,
      incrementoMinimo: s.incrementoMinimo,
      precioActual: s.precioActual,
      pujaMinima: pujaMinima(s),
      totalPujas: s.totalPujas,
      ganadorProvisionalId: s.ganadorProvisionalId,
      ganadorProvisional: s.ganadorProvisionalId ? enmascarar(s.ganadorProvisional?.nombre) : null,
      fechaInicio: s.fechaInicio,
      fechaFin: s.fechaFin,
      estado: s.estado,
      version: s.version,
    };
  }
}

// ---------- Motor de pujas ----------
@Injectable()
export class MotorPujasService {
  private readonly ventanaSeg = Number(process.env.ANTIFRANCOTIRADOR_VENTANA_SEG ?? 30);
  private readonly extensionSeg = Number(process.env.ANTIFRANCOTIRADOR_EXTENSION_SEG ?? 30);

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly notificaciones: NotificacionesService,
    private readonly eventos: EventEmitter2,
  ) {}

  /**
   * Registra una puja con exclusión mutua por subasta: la fila de la subasta se bloquea
   * (SELECT ... FOR UPDATE) durante la transacción, lo que serializa las pujas de un mismo
   * bien y garantiza orden total (ASR-2). La difusión ocurre solo después del commit.
   */
  async pujar(subastaId: number, postor: UsuarioToken, monto: number): Promise<ResultadoPuja> {
    const notificar: Notificacion[] = [];
    let evento: PujaAceptadaEvento | null = null;

    const resultado = await this.ds.transaction(async (m) => {
      const s = await m.findOne(Subasta, { where: { id: subastaId }, lock: { mode: 'pessimistic_write' } });
      if (!s) throw new NotFoundException('Subasta no encontrada.');
      const ahora = new Date();
      const motivo = evaluarPuja(s, postor.id, postor.rol, monto, ahora);

      if (motivo) {
        await m.save(Puja, m.create(Puja, { subastaId, postorId: postor.id, monto, estado: 'RECHAZADA', motivoRechazo: motivo }));
        return {
          aceptada: false, motivo, mensaje: DESCRIPCION_RECHAZO[motivo],
          precioActual: s.precioActual, pujaMinima: pujaMinima(s), fechaFin: s.fechaFin.toISOString(),
        } as ResultadoPuja;
      }

      const anterior = s.ganadorProvisionalId;
      const puja = await m.save(Puja, m.create(Puja, { subastaId, postorId: postor.id, monto, estado: 'ACEPTADA', motivoRechazo: null }));
      s.precioActual = monto;
      s.ganadorProvisionalId = postor.id;
      s.totalPujas += 1;
      s.version += 1;
      s.fechaFin = calcularNuevaFechaFin(s.fechaFin, ahora, this.ventanaSeg, this.extensionSeg);
      await m.save(Subasta, s);

      if (anterior && anterior !== postor.id) {
        notificar.push(await this.notificaciones.registrar(
          m, anterior, TipoNotificacion.PUJA_SUPERADA,
          `Su puja en "${s.titulo}" fue superada. Nuevo precio: ${dinero(monto)}.`, s.id,
        ));
      }

      const minima = pujaMinima(s);
      evento = {
        subastaId: s.id, pujaId: puja.id, monto, postorId: postor.id, postorNombre: enmascarar(postor.nombre),
        precioActual: s.precioActual, pujaMinima: minima, totalPujas: s.totalPujas,
        fechaFin: s.fechaFin.toISOString(), version: s.version, creadoEn: puja.creadoEn.toISOString(),
      };
      return {
        aceptada: true, mensaje: 'Puja aceptada.', pujaId: puja.id,
        precioActual: s.precioActual, pujaMinima: minima, fechaFin: s.fechaFin.toISOString(),
      } as ResultadoPuja;
    });

    if (evento) this.eventos.emit(EVENTO_PUJA_ACEPTADA, evento);
    await this.notificaciones.publicar(notificar);
    return resultado;
  }
}

// ---------- Planificador de cierre ----------
@Injectable()
export class PlanificadorCierreService {
  private readonly log = new Logger('PlanificadorCierre');
  private ocupado = false;

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly notificaciones: NotificacionesService,
    private readonly eventos: EventEmitter2,
  ) {}

  /**
   * Cada segundo activa las subastas programadas y cierra las vencidas.
   * Al consultar la base de datos (no temporizadores en memoria) sobrevive a reinicios;
   * FOR UPDATE SKIP LOCKED evita que dos réplicas cierren la misma subasta (ASR-5).
   */
  @Interval(1000)
  async tick() {
    if (this.ocupado || process.env.PLANIFICADOR_ACTIVO === 'false') return;
    this.ocupado = true;
    try {
      await this.activarProgramadas();
      await this.cerrarVencidas();
    } catch (e) {
      this.log.error(`Error en el planificador: ${e}`);
    } finally {
      this.ocupado = false;
    }
  }

  private async activarProgramadas() {
    const filas: Subasta[] = await this.ds.transaction(async (m) => {
      const lista = await m.createQueryBuilder(Subasta, 's')
        .setLock('pessimistic_write').setOnLocked('skip_locked')
        .where('s.estado = :e AND s.fechaInicio <= now()', { e: EstadoSubasta.PROGRAMADA })
        .limit(50).getMany();
      for (const s of lista) {
        validarTransicion(s.estado, EstadoSubasta.ACTIVA);
        s.estado = EstadoSubasta.ACTIVA;
        s.version += 1;
        await m.save(Subasta, s);
      }
      return lista;
    });
    for (const s of filas) {
      this.eventos.emit(EVENTO_SUBASTA_ESTADO, {
        subastaId: s.id, estado: s.estado, precioActual: s.precioActual,
        ganadorId: null, ganadorNombre: null, fechaFin: s.fechaFin.toISOString(),
      } as SubastaEstadoEvento);
    }
  }

  async cerrarVencidas() {
    const eventos: SubastaEstadoEvento[] = [];
    const notificar: Notificacion[] = [];

    await this.ds.transaction(async (m) => {
      const vencidas = await m.createQueryBuilder(Subasta, 's')
        .setLock('pessimistic_write').setOnLocked('skip_locked')
        .where('s.estado = :e AND s.fechaFin <= now()', { e: EstadoSubasta.ACTIVA })
        .orderBy('s.fechaFin', 'ASC')
        .limit(20).getMany();

      for (const s of vencidas) {
        validarTransicion(s.estado, EstadoSubasta.CERRADA);
        const final = s.ganadorProvisionalId ? EstadoSubasta.ADJUDICADA : EstadoSubasta.DESIERTA;
        validarTransicion(EstadoSubasta.CERRADA, final);
        s.estado = final;
        s.version += 1;
        await m.save(Subasta, s);

        let ganadorNombre: string | null = null;
        if (final === EstadoSubasta.ADJUDICADA && s.ganadorProvisionalId) {
          // La restricción UNIQUE(subasta_id) garantiza una sola adjudicación por subasta.
          await m.insert(Adjudicacion, { subastaId: s.id, ganadorId: s.ganadorProvisionalId, montoFinal: s.precioActual });
          const g = await m.findOne(Usuario, { where: { id: s.ganadorProvisionalId } });
          ganadorNombre = enmascarar(g?.nombre);
          notificar.push(await this.notificaciones.registrar(m, s.ganadorProvisionalId, TipoNotificacion.SUBASTA_GANADA,
            `¡Ganó la subasta "${s.titulo}" por ${dinero(s.precioActual)}!`, s.id));
          notificar.push(await this.notificaciones.registrar(m, s.vendedorId, TipoNotificacion.SUBASTA_VENDIDA,
            `Su subasta "${s.titulo}" se adjudicó por ${dinero(s.precioActual)}.`, s.id));
        } else {
          notificar.push(await this.notificaciones.registrar(m, s.vendedorId, TipoNotificacion.SUBASTA_DESIERTA,
            `Su subasta "${s.titulo}" cerró sin pujas (desierta).`, s.id));
        }
        this.log.log(`Subasta ${s.id} cerrada: ${final}`);
        eventos.push({
          subastaId: s.id, estado: final, precioActual: s.precioActual,
          ganadorId: s.ganadorProvisionalId, ganadorNombre, fechaFin: s.fechaFin.toISOString(),
        });
      }
    });

    for (const e of eventos) this.eventos.emit(EVENTO_SUBASTA_ESTADO, e);
    await this.notificaciones.publicar(notificar);
    return eventos.length;
  }
}

// ---------- Controlador REST ----------
@Controller('subastas')
export class SubastasController {
  constructor(private readonly svc: SubastasService, private readonly motor: MotorPujasService) {}

  @Get()
  listar(@Query('estado') estado?: string, @Query('q') q?: string, @Query('categoria') categoria?: string,
    @Query('vendedorId') vendedorId?: string) {
    return this.svc.listar({ estado, q, categoria, vendedorId: vendedorId ? Number(vendedorId) : undefined });
  }

  @Get('categorias')
  categorias() {
    return CATEGORIAS;
  }

  @Get(':id')
  detalle(@Param('id', ParseIntPipe) id: number) {
    return this.svc.detalle(id);
  }

  @Get(':id/pujas')
  historial(@Param('id', ParseIntPipe) id: number) {
    return this.svc.historial(id);
  }

  @Post()
  @UseGuards(JwtGuard)
  @Roles(Rol.VENDEDOR)
  crear(@UsuarioActual() u: UsuarioToken, @Body() dto: CrearSubastaDto) {
    return this.svc.crear(u, dto);
  }

  @Post(':id/cancelar')
  @HttpCode(200)
  @UseGuards(JwtGuard)
  @Roles(Rol.VENDEDOR, Rol.ADMIN)
  cancelar(@UsuarioActual() u: UsuarioToken, @Param('id', ParseIntPipe) id: number) {
    return this.svc.cancelar(u, id);
  }

  @Post(':id/pujas')
  @HttpCode(200)
  @UseGuards(JwtGuard)
  @Roles(Rol.POSTOR, Rol.VENDEDOR)
  async pujar(@UsuarioActual() u: UsuarioToken, @Param('id', ParseIntPipe) id: number, @Body() dto: PujaDto) {
    const r = await this.motor.pujar(id, u, dto.monto);
    if (!r.aceptada) throw new UnprocessableEntityException(r);
    return r;
  }
}

@Controller()
export class SistemaController {
  @Get('tiempo')
  tiempo() {
    return { horaServidor: new Date().toISOString() };
  }

  @Get('salud')
  salud() {
    return { estado: 'ok', instancia: process.env.INSTANCIA || 'local', horaServidor: new Date().toISOString() };
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Subasta, Puja, Usuario, Adjudicacion]), AutenticacionModule, NotificacionesModule],
  controllers: [SubastasController, SistemaController],
  providers: [SubastasService, MotorPujasService, PlanificadorCierreService],
  exports: [SubastasService, MotorPujasService],
})
export class SubastasModule {}

