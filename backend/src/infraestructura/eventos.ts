/** Eventos de aplicación publicados tras confirmar cada transacción. */
export const EVENTO_PUJA_ACEPTADA = 'puja.aceptada';
export const EVENTO_SUBASTA_ESTADO = 'subasta.estado';
export const EVENTO_NOTIFICACION = 'notificacion.creada';

export interface PujaAceptadaEvento {
  subastaId: number;
  pujaId: number;
  monto: number;
  postorId: number;
  postorNombre: string;
  precioActual: number;
  pujaMinima: number;
  totalPujas: number;
  fechaFin: string;
  version: number;
  creadoEn: string;
}

export interface SubastaEstadoEvento {
  subastaId: number;
  estado: string;
  precioActual: number;
  ganadorId: number | null;
  ganadorNombre: string | null;
  fechaFin: string;
}

export interface NotificacionEvento {
  id: number;
  usuarioId: number;
  tipo: string;
  mensaje: string;
  subastaId: number | null;
  creadoEn: string;
}
