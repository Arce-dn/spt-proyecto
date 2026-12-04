/**
 * Capa de dominio de SPT.
 * Contiene las reglas invariantes del negocio sin dependencias de infraestructura
 * (no conoce NestJS, TypeORM ni Socket.IO).
 */

export enum EstadoSubasta {
  PROGRAMADA = 'PROGRAMADA',
  ACTIVA = 'ACTIVA',
  CERRADA = 'CERRADA',
  ADJUDICADA = 'ADJUDICADA',
  DESIERTA = 'DESIERTA',
  CANCELADA = 'CANCELADA',
}

export enum Rol {
  POSTOR = 'POSTOR',
  VENDEDOR = 'VENDEDOR',
  ADMIN = 'ADMIN',
}

export enum MotivoRechazo {
  SUBASTA_NO_ACTIVA = 'SUBASTA_NO_ACTIVA',
  SUBASTA_VENCIDA = 'SUBASTA_VENCIDA',
  VENDEDOR_NO_PUEDE_PUJAR = 'VENDEDOR_NO_PUEDE_PUJAR',
  MONTO_INSUFICIENTE = 'MONTO_INSUFICIENTE',
  YA_ES_MEJOR_POSTOR = 'YA_ES_MEJOR_POSTOR',
  ROL_NO_PERMITIDO = 'ROL_NO_PERMITIDO',
}

export const DESCRIPCION_RECHAZO: Record<MotivoRechazo, string> = {
  [MotivoRechazo.SUBASTA_NO_ACTIVA]: 'La subasta no está activa.',
  [MotivoRechazo.SUBASTA_VENCIDA]: 'El plazo de la subasta ya venció.',
  [MotivoRechazo.VENDEDOR_NO_PUEDE_PUJAR]: 'El vendedor no puede pujar en su propia subasta.',
  [MotivoRechazo.MONTO_INSUFICIENTE]: 'El monto es menor que la puja mínima permitida.',
  [MotivoRechazo.YA_ES_MEJOR_POSTOR]: 'Usted ya tiene la puja más alta.',
  [MotivoRechazo.ROL_NO_PERMITIDO]: 'Su rol no le permite pujar.',
};

/** Transiciones válidas de la máquina de estados de la subasta. */
const TRANSICIONES: Record<EstadoSubasta, EstadoSubasta[]> = {
  [EstadoSubasta.PROGRAMADA]: [EstadoSubasta.ACTIVA, EstadoSubasta.CANCELADA],
  [EstadoSubasta.ACTIVA]: [EstadoSubasta.CERRADA, EstadoSubasta.CANCELADA],
  [EstadoSubasta.CERRADA]: [EstadoSubasta.ADJUDICADA, EstadoSubasta.DESIERTA],
  [EstadoSubasta.ADJUDICADA]: [],
  [EstadoSubasta.DESIERTA]: [],
  [EstadoSubasta.CANCELADA]: [],
};

export function puedeTransitar(desde: EstadoSubasta, hacia: EstadoSubasta): boolean {
  return TRANSICIONES[desde].includes(hacia);
}

export function validarTransicion(desde: EstadoSubasta, hacia: EstadoSubasta): void {
  if (!puedeTransitar(desde, hacia)) {
    throw new Error(`Transición de estado inválida: ${desde} → ${hacia}`);
  }
}

/** Redondeo a centavos para evitar errores de coma flotante. */
export function aCentavos(valor: number): number {
  return Math.round(valor * 100);
}

export interface EstadoParaPuja {
  estado: EstadoSubasta;
  vendedorId: number;
  precioBase: number;
  precioActual: number;
  incrementoMinimo: number;
  ganadorProvisionalId: number | null;
  fechaFin: Date;
}

/** Monto mínimo que debe ofrecer la siguiente puja. */
export function pujaMinima(s: Pick<EstadoParaPuja, 'precioBase' | 'precioActual' | 'incrementoMinimo' | 'ganadorProvisionalId'>): number {
  if (s.ganadorProvisionalId === null) return s.precioBase;
  return (aCentavos(s.precioActual) + aCentavos(s.incrementoMinimo)) / 100;
}

/**
 * Evalúa si una puja es aceptable. Devuelve null si es válida o el motivo de rechazo.
 * Invariantes: subasta ACTIVA y vigente, el postor no es el vendedor,
 * monto >= precio actual + incremento mínimo (o >= precio base si no hay pujas).
 */
export function evaluarPuja(
  s: EstadoParaPuja,
  postorId: number,
  rolPostor: Rol,
  monto: number,
  ahora: Date,
): MotivoRechazo | null {
  if (rolPostor === Rol.ADMIN) return MotivoRechazo.ROL_NO_PERMITIDO;
  if (s.estado !== EstadoSubasta.ACTIVA) return MotivoRechazo.SUBASTA_NO_ACTIVA;
  if (ahora.getTime() >= s.fechaFin.getTime()) return MotivoRechazo.SUBASTA_VENCIDA;
  if (s.vendedorId === postorId) return MotivoRechazo.VENDEDOR_NO_PUEDE_PUJAR;
  if (s.ganadorProvisionalId === postorId) return MotivoRechazo.YA_ES_MEJOR_POSTOR;
  if (aCentavos(monto) < aCentavos(pujaMinima(s))) return MotivoRechazo.MONTO_INSUFICIENTE;
  return null;
}

/**
 * Regla anti-francotirador (tomada del benchmarking): si una puja aceptada llega
 * dentro de la ventana final, el cierre se extiende para dar oportunidad de respuesta.
 */
export function calcularNuevaFechaFin(fechaFin: Date, ahora: Date, ventanaSeg: number, extensionSeg: number): Date {
  if (ventanaSeg <= 0 || extensionSeg <= 0) return fechaFin;
  const restanteMs = fechaFin.getTime() - ahora.getTime();
  if (restanteMs <= ventanaSeg * 1000) {
    return new Date(ahora.getTime() + extensionSeg * 1000);
  }
  return fechaFin;
}
