import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsNumber, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';

export class CrearSubastaDto {
  @IsString() @Length(3, 120)
  titulo: string;

  @IsOptional() @IsString() @MaxLength(1000)
  descripcion?: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01)
  precioBase: number;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01)
  incrementoMinimo: number;

  /** Duración en minutos (1 minuto a 7 días). */
  @Type(() => Number) @IsInt() @Min(1) @Max(10080)
  duracionMinutos: number;

  /** Opcional: si se omite, la subasta inicia de inmediato (ACTIVA). */
  @IsOptional() @IsDateString()
  fechaInicio?: string;
}

export class PujaDto {
  @Type(() => Number) @IsNumber()
  monto: number;
}
