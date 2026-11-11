import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SubastasController } from './subastas.controller';
import { SubastasService } from './subastas.service';
import { SubastasRepositorio } from './subastas.repositorio';

@Module({
  imports: [AuthModule],
  controllers: [SubastasController],
  providers: [SubastasService, SubastasRepositorio],
  exports: [SubastasService, SubastasRepositorio],
})
export class SubastasModule {}
