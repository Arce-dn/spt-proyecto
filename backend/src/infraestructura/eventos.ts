/**
 * Eventos de dominio publicados dentro de la aplicación (patrón Publicación/Suscripción).
 * El Motor de Pujas y el Planificador solo PUBLICAN; el Gateway WebSocket y
 * Notificaciones se SUSCRIBEN. Así el motor no conoce a los clientes conectados (ASR-6).
 */
export const EVENTOS = {
  PUJA_ACEPTADA: 'puja.aceptada',
  SUBASTA_ACTIVADA: 'subasta.activada',
  SUBASTA_CERRADA: 'subasta.cerrada',
  SUBASTA_CANCELADA: 'subasta.cancelada',
  NOTIFICACION_CREADA: 'notificacion.creada',
} as const;

export interface PujaAceptadaEvento {
  subastaId: number;
  titulo: string;
  vendedorId: number;
  puja: { id: number; monto: number; fecha: string; postorId: number; postor: string };
  precioActual: number;
  montoMinimo: number;
  ganadorId: number;
  ganador: string;
  anteriorGanadorId: number | null;
  version: number;
}

export interface SubastaCerradaEvento {
  subastaId: number;
  titulo: string;
  estado: 'ADJUDICADA' | 'DESIERTA';
  vendedorId: number;
  ganadorId: number | null;
  ganador: string | null;
  precioFinal: number;
  fechaCierre: string;
}
