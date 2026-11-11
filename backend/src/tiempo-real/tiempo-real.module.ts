import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PujasModule } from '../pujas/pujas.module';
import { SubastasModule } from '../subastas/subastas.module';
import { SubastasGateway } from './subastas.gateway';

@Module({
  imports: [AuthModule, PujasModule, SubastasModule],
  providers: [SubastasGateway],
})
export class TiempoRealModule {}
