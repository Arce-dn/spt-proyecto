import { io } from 'socket.io-client';

/* ---------- Sesión ---------- */
let token = localStorage.getItem('spt_token');

export function guardarSesion(sesion) {
  token = sesion?.token ?? null;
  if (sesion) {
    localStorage.setItem('spt_token', sesion.token);
    localStorage.setItem('spt_usuario', JSON.stringify(sesion.usuario));
  } else {
    localStorage.removeItem('spt_token');
    localStorage.removeItem('spt_usuario');
  }
}

export function usuarioGuardado() {
  try {
    return JSON.parse(localStorage.getItem('spt_usuario'));
  } catch {
    return null;
  }
}

/* ---------- API REST ---------- */
export async function api(ruta, { method = 'GET', body } = {}) {
  const r = await fetch('/api' + ruta, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = Array.isArray(datos.message) ? datos.message.join('. ') : datos.message;
    const error = new Error(m || r.statusText);
    error.status = r.status;
    throw error;
  }
  return datos;
}

/* ---------- WebSocket (Socket.IO) ---------- */
let socket = null;

/** Abre la conexión en tiempo real autenticada con el JWT (handshake). */
export function conectarSocket() {
  socket?.disconnect();
  socket = io({ transports: ['websocket'], auth: { token }, reconnectionDelay: 500, reconnectionDelayMax: 2000 });
  return socket;
}

export const obtenerSocket = () => socket;

export function desconectarSocket() {
  socket?.disconnect();
  socket = null;
}

/** Envía un mensaje y espera el acuse (ack) del servidor, con tiempo límite. */
export function emitir(evento, datos, msLimite = 5000) {
  return new Promise((resolve, reject) => {
    if (!socket?.connected) return reject(new Error('Sin conexión en tiempo real'));
    socket.timeout(msLimite).emit(evento, datos, (err, respuesta) => (err ? reject(new Error('El servidor no respondió')) : resolve(respuesta)));
  });
}

/* ---------- Formato ---------- */
export const dinero = (v) => new Intl.NumberFormat('es-SV', { style: 'currency', currency: 'USD' }).format(v ?? 0);

export function tiempoRestante(ms) {
  if (ms <= 0) return '00:00';
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const seg = s % 60;
  const dos = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${dos(m)}:${dos(seg)}` : `${dos(m)}:${dos(seg)}`;
}

export const ETIQUETA_ESTADO = {
  PROGRAMADA: 'Programada',
  ACTIVA: 'Activa',
  ADJUDICADA: 'Adjudicada',
  DESIERTA: 'Desierta',
  CANCELADA: 'Cancelada',
};
