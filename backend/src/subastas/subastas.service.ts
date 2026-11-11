import { ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DbService } from '../infraestructura/db.service';
import { EVENTOS } from '../infraestructura/eventos';
import { puedeCancelar } from '../dominio/reglas-subasta';
import { UsuarioToken } from '../auth/auth.service';
import { CrearSubastaDto } from './subastas.dto';
import { SubastasRepositorio } from './subastas.repositorio';

/** Componente "Gestión de Subastas": crear, consultar y cancelar. */
@Injectable()
export class SubastasService {
  constructor(
    private readonly repo: SubastasRepositorio,
    private readonly db: DbService,
    private readonly eventos: EventEmitter2,
  ) {}

  listar() {
    return this.repo.listar();
  }

  /**
   * Estado vigente de una subasta. Es lo que recibe un cliente al entrar a la sala
   * o al RECONECTARSE (ASR-3): la base de datos es la fuente de verdad.
   */
  async estadoVigente(id: number) {
    const subasta = await this.repo.obtener(id);
    if (!subasta) throw new NotFoundException('Subasta no encontrada');
    const pujas = await this.repo.pujasAceptadas(id);
    return { subasta, pujas, horaServidor: new Date().toISOString() };
  }

  async historial(id: number) {
    if (!(await this.repo.obtener(id))) throw new NotFoundException('Subasta no encontrada');
    return this.repo.historial(id);
  }

  async crear(vendedor: UsuarioToken, dto: CrearSubastaDto) {
    const ahora = new Date();
    const inicio = dto.fechaInicio ? new Date(dto.fechaInicio) : ahora;
    const fin = new Date(inicio.getTime() + dto.duracionMinutos * 60_000);
    if (fin <= ahora) throw new UnprocessableEntityException('La subasta terminaría en el pasado');
    const id = await this.repo.crear(vendedor.id, {
      titulo: dto.titulo,
      descripcion: dto.descripcion,
      precioBase: dto.precioBase,
      incrementoMinimo: dto.incrementoMinimo,
      inicio,
      fin,
      estado: inicio <= ahora ? 'ACTIVA' : 'PROGRAMADA',
    });
    return this.repo.obtener(id);
  }

  async cancelar(id: number, usuario: UsuarioToken) {
    await this.db.transaccion(async (c) => {
      const s = await this.repo.obtenerParaActualizar(c, id);
      if (!s) throw new NotFoundException('Subasta no encontrada');
      if (s.vendedor_id !== usuario.id) throw new ForbiddenException('Solo el vendedor puede cancelar su subasta');
      if (!puedeCancelar({ estado: s.estado, ganadorId: s.ganador_id })) {
        throw new UnprocessableEntityException('Solo se puede cancelar una subasta sin pujas');
      }
      await c.query(`UPDATE subastas SET estado = 'CANCELADA', fecha_cierre = now(), version = version + 1 WHERE id = $1`, [id]);
    });
    this.eventos.emit(EVENTOS.SUBASTA_CANCELADA, { subastaId: id });
    return this.repo.obtener(id);
  }
}
