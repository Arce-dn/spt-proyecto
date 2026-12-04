export type Rol = 'POSTOR' | 'VENDEDOR' | 'ADMIN';
export type Estado = 'PROGRAMADA' | 'ACTIVA' | 'CERRADA' | 'ADJUDICADA' | 'DESIERTA' | 'CANCELADA';

export interface Usuario { id: number; nombre: string; correo?: string; rol: Rol }

export interface SubastaResumen {
  id: number;
  titulo: string;
  categoria: string;
  imagenUrl: string | null;
  vendedorId: number;
  vendedor: string | null;
  precioBase: number;
  incrementoMinimo: number;
  precioActual: number;
  pujaMinima: number;
  totalPujas: number;
  ganadorProvisionalId: number | null;
  ganadorProvisional: string | null;
  fechaInicio: string;
  fechaFin: string;
  estado: Estado;
  version: number;
}

export interface PujaHistorial { id: number; monto: number; postorId: number; postor: string; creadoEn: string }
export interface SubastaDetalle extends SubastaResumen { descripcion: string; historial: PujaHistorial[]; horaServidor: string }

export interface Notificacion {
  id: number; tipo: string; mensaje: string; subastaId: number | null; leida: boolean; creadoEn: string;
}

export interface ResultadoPuja {
  aceptada: boolean; motivo?: string; mensaje: string; precioActual: number; pujaMinima: number; fechaFin: string;
}

const CLAVE = 'spt.sesion';

export function leerSesion(): { token: string; usuario: Usuario } | null {
  try {
    const t = localStorage.getItem(CLAVE);
    return t ? JSON.parse(t) : null;
  } catch {
    return null;
  }
}
export function guardarSesion(s: { token: string; usuario: Usuario } | null) {
  try {
    if (s) localStorage.setItem(CLAVE, JSON.stringify(s));
    else localStorage.removeItem(CLAVE);
  } catch { /* almacenamiento no disponible */ }
}

export class ErrorApi extends Error {
  constructor(public estado: number, mensaje: string, public datos?: any) { super(mensaje); }
}

export async function api<T>(ruta: string, opciones: { metodo?: string; cuerpo?: unknown } = {}): Promise<T> {
  const sesion = leerSesion();
  const r = await fetch(`/api${ruta}`, {
    method: opciones.metodo || 'GET',
    headers: {
      'content-type': 'application/json',
      ...(sesion ? { authorization: `Bearer ${sesion.token}` } : {}),
    },
    body: opciones.cuerpo !== undefined ? JSON.stringify(opciones.cuerpo) : undefined,
  });
  if (r.status === 204) return undefined as T;
  const datos = await r.json().catch(() => null);
  if (!r.ok) {
    if (r.status === 401 && sesion) {
      guardarSesion(null);
      window.dispatchEvent(new Event('spt:sesion-expirada'));
    }
    const m = Array.isArray(datos?.message) ? datos.message.join(' ') : datos?.message || datos?.mensaje || 'Error inesperado.';
    throw new ErrorApi(r.status, m, datos);
  }
  return datos as T;
}

export const dinero = (v: number) =>
  new Intl.NumberFormat('es-SV', { style: 'currency', currency: 'USD' }).format(v);

export const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString('es-SV', { dateStyle: 'medium', timeStyle: 'short' });

export const ETIQUETA_ESTADO: Record<Estado, string> = {
  PROGRAMADA: 'Programada',
  ACTIVA: 'En curso',
  CERRADA: 'Cerrada',
  ADJUDICADA: 'Adjudicada',
  DESIERTA: 'Desierta',
  CANCELADA: 'Cancelada',
};
