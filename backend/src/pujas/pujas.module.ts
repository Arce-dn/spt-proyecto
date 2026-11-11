import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SubastasModule } from '../subastas/subastas.module';
import { MotorPujasService } from './motor-pujas.service';
import { PujasController } from './pujas.controller';

@Module({
  imports: [AuthModule, SubastasModule],
  controllers: [PujasController],
  providers: [MotorPujasService],
  exports: [MotorPujasService],
})
export class PujasModule {}
