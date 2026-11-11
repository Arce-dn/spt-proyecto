import { Body, Controller, HttpCode, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { MotorPujasService } from './motor-pujas.service';
import { PujaDto } from '../subastas/subastas.dto';
import { JwtGuard, Roles, RolesGuard, UsuarioActual } from '../auth/guardas';
import { UsuarioToken } from '../auth/auth.service';

/**
 * Entrada REST alternativa al Motor de Pujas. El canal principal es WebSocket
 * (evento "pujar"); este endpoint sirve como degradación (riesgo R3) y para las
 * pruebas automatizadas de concurrencia.
 */
@Controller('subastas')
export class PujasController {
  constructor(private readonly motor: MotorPujasService) {}

  @Post(':id/pujas')
  @HttpCode(200)
  @UseGuards(JwtGuard, RolesGuard)
  @Roles('POSTOR')
  pujar(@Param('id', ParseIntPipe) id: number, @UsuarioActual() u: UsuarioToken, @Body() dto: PujaDto) {
    return this.motor.pujar(id, u, dto.monto);
  }
}
