import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { UsuariosRepositorio } from './usuarios.repositorio';
import { JwtGuard, RolesGuard } from './guardas';
import { SemillaService } from './semilla.service';

@Module({
  imports: [
    JwtModule.register({
      secret: process.env.JWT_SECRET ?? 'secreto-solo-para-desarrollo',
      signOptions: { expiresIn: '2h' },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, UsuariosRepositorio, JwtGuard, RolesGuard, SemillaService],
  exports: [AuthService, JwtGuard, RolesGuard],
})
export class AuthModule {}
