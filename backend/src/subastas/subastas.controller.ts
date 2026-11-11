import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { SubastasService } from './subastas.service';
import { CrearSubastaDto } from './subastas.dto';
import { JwtGuard, Roles, RolesGuard, UsuarioActual } from '../auth/guardas';
import { UsuarioToken } from '../auth/auth.service';

@Controller('subastas')
export class SubastasController {
  constructor(private readonly subastas: SubastasService) {}

  /** Catálogo público de subastas. */
  @Get()
  listar() {
    return this.subastas.listar();
  }

  /** Estado vigente: subasta + últimas pujas + hora del servidor. */
  @Get(':id')
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.subastas.estadoVigente(id);
  }

  /** Historial de auditoría (incluye pujas rechazadas con su motivo). */
  @Get(':id/pujas')
  @UseGuards(JwtGuard)
  historial(@Param('id', ParseIntPipe) id: number) {
    return this.subastas.historial(id);
  }

  @Post()
  @UseGuards(JwtGuard, RolesGuard)
  @Roles('VENDEDOR')
  crear(@UsuarioActual() u: UsuarioToken, @Body() dto: CrearSubastaDto) {
    return this.subastas.crear(u, dto);
  }

  @Post(':id/cancelar')
  @HttpCode(200)
  @UseGuards(JwtGuard, RolesGuard)
  @Roles('VENDEDOR')
  cancelar(@Param('id', ParseIntPipe) id: number, @UsuarioActual() u: UsuarioToken) {
    return this.subastas.cancelar(id, u);
  }
}
