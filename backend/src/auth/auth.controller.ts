import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { AuthService, UsuarioToken } from './auth.service';
import { LoginDto, RegistroDto } from './auth.dto';
import { JwtGuard, UsuarioActual } from './guardas';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('registro')
  registrar(@Body() dto: RegistroDto) {
    return this.auth.registrar(dto);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.auth.iniciarSesion(dto);
  }

  @Get('yo')
  @UseGuards(JwtGuard)
  yo(@UsuarioActual() usuario: UsuarioToken) {
    return usuario;
  }
}
