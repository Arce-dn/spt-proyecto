/**
 * Capa de DOMINIO (vista funcional, componente "Dominio").
 * Reglas e invariantes de la subasta. No depende de ninguna otra capa
 * (ni de NestJS, ni de la base de datos): se puede probar de forma aislada.
 */

export type EstadoSubasta = 'PROGRAMADA' | 'ACTIVA' | 'ADJUDICADA' | 'DESIERTA' | 'CANCELADA';

export type MotivoRechazo =
  | 'SUBASTA_NO_ACTIVA'
  | 'SUBASTA_VENCIDA'
  | 'PUJA_PROPIA'
  | 'YA_VA_GANANDO'
  | 'MONTO_INVALIDO'
  | 'MONTO_INSUFICIENTE';

export interface SubastaParaPuja {
  estado: EstadoSubasta;
  vendedorId: number;
  precioActual: number;
  incrementoMinimo: number;
  ganadorId: number | null;
  fechaFin: Date;
}

export type ResultadoValidacion =
  | { ok: true }
  | { ok: false; motivo: MotivoRechazo; mensaje: string };

/** Máquina de estados de la subasta (patrón State simplificado). */
const TRANSICIONES: Record<EstadoSubasta, EstadoSubasta[]> = {
  PROGRAMADA: ['ACTIVA', 'CANCELADA'],
  ACTIVA: ['ADJUDICADA', 'DESIERTA', 'CANCELADA'],
  ADJUDICADA: [],
  DESIERTA: [],
  CANCELADA: [],
};

export function puedeTransitar(de: EstadoSubasta, a: EstadoSubasta): boolean {
  return TRANSICIONES[de].includes(a);
}

/** Estado final al vencer el plazo: con ganador se adjudica; sin pujas queda desierta. */
export function estadoDeCierre(ganadorId: number | null): EstadoSubasta {
  return ganadorId == null ? 'DESIERTA' : 'ADJUDICADA';
}

/** Solo se cancela si aún no hay pujas aceptadas. */
export function puedeCancelar(s: Pick<SubastaParaPuja, 'estado' | 'ganadorId'>): boolean {
  return s.ganadorId == null && puedeTransitar(s.estado, 'CANCELADA');
}

/** Límite de la columna NUMERIC(12,2). */
export const MONTO_MAXIMO = 9_999_999_999.99;

/** Los montos se comparan en centavos (enteros) para evitar errores de coma flotante. */
export const aCentavos = (v: number | string): number => Math.round(Number(v) * 100);

/**
 * Monto mínimo aceptable para la siguiente puja:
 * - sin pujas previas: el precio base (precio actual inicial);
 * - con pujas: precio actual + incremento mínimo.
 */
export function montoMinimo(s: Pick<SubastaParaPuja, 'precioActual' | 'incrementoMinimo' | 'ganadorId'>): number {
  if (s.ganadorId == null) return aCentavos(s.precioActual) / 100;
  return (aCentavos(s.precioActual) + aCentavos(s.incrementoMinimo)) / 100;
}

/**
 * Invariante principal (Documento de arquitectura, VP3):
 * una puja se acepta solo si la subasta está ACTIVA y no vencida,
 * el postor no es el vendedor ni ya es el ganador provisional,
 * y el monto >= monto mínimo.
 */
export function validarPuja(
  s: SubastaParaPuja,
  postorId: number,
  monto: number,
  ahora: Date = new Date(),
): ResultadoValidacion {
  if (s.estado !== 'ACTIVA') {
    return { ok: false, motivo: 'SUBASTA_NO_ACTIVA', mensaje: 'La subasta no está activa.' };
  }
  if (ahora.getTime() >= s.fechaFin.getTime()) {
    return { ok: false, motivo: 'SUBASTA_VENCIDA', mensaje: 'El plazo de la subasta ya venció.' };
  }
  if (postorId === s.vendedorId) {
    return { ok: false, motivo: 'PUJA_PROPIA', mensaje: 'El vendedor no puede pujar en su propia subasta.' };
  }
  const tieneMasDeDosDecimales = Math.abs(monto * 100 - Math.round(monto * 100)) > 1e-6;
  if (!Number.isFinite(monto) || monto <= 0 || monto > MONTO_MAXIMO || tieneMasDeDosDecimales) {
    return { ok: false, motivo: 'MONTO_INVALIDO', mensaje: 'El monto no es válido.' };
  }
  if (s.ganadorId === postorId) {
    return { ok: false, motivo: 'YA_VA_GANANDO', mensaje: 'Usted ya tiene la puja más alta.' };
  }
  const minimo = montoMinimo(s);
  if (aCentavos(monto) < aCentavos(minimo)) {
    return {
      ok: false,
      motivo: 'MONTO_INSUFICIENTE',
      mensaje: `El monto debe ser al menos $${minimo.toFixed(2)}.`,
    };
  }
  return { ok: true };
}
