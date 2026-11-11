import { Module } from '@nestjs/common';
import { PlanificadorCierreService } from './planificador-cierre.service';

@Module({
  providers: [PlanificadorCierreService],
})
export class CierreModule {}
