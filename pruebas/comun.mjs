// Utilidades compartidas por las pruebas de verificación de SPT.
// Variables de entorno:
//   SPT_URLS  lista separada por comas de URLs base (por defecto http://localhost:8080)
//             p. ej. "http://localhost:3001,http://localhost:3002" para repartir entre instancias.
import { io } from 'socket.io-client';

export const URLS = (process.env.SPT_URLS || 'http://localhost:8080').split(',').map((u) => u.trim().replace(/\/$/, ''));
export const url = (i = 0) => URLS[i % URLS.length];

export async function api(metodo, ruta, { token, cuerpo, base = url(0) } = {}) {
  const r = await fetch(`${base}/api${ruta}`, {
    method: metodo,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  let datos = null;
  try { datos = await r.json(); } catch { /* sin cuerpo */ }
  return { estado: r.status, datos };
}

export async function login(correo, contrasena = 'Spt2026!') {
  const r = await api('POST', '/auth/login', { cuerpo: { correo, contrasena } });
  if (r.estado !== 200) throw new Error(`Login fallido para ${correo}: ${r.estado}`);
  return r.datos;
}

const sufijo = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export async function registrar(rol = 'POSTOR', nombre) {
  const correo = `prueba-${sufijo()}@spt.local`;
  const r = await api('POST', '/auth/registro', {
    cuerpo: { nombre: nombre || `Usuario ${rol.toLowerCase()} ${sufijo()}`, correo, contrasena: 'Prueba2026!', rol },
  });
  if (r.estado !== 201) throw new Error(`Registro fallido: ${r.estado} ${JSON.stringify(r.datos)}`);
  return r.datos;
}

export async function crearSubasta(tokenVendedor, extra = {}) {
  const r = await api('POST', '/subastas', {
    token: tokenVendedor,
    cuerpo: {
      titulo: `Bien de prueba ${sufijo()}`,
      descripcion: 'Subasta creada automáticamente por las pruebas de verificación.',
      precioBase: 100, incrementoMinimo: 5, duracionMinutos: 30, ...extra,
    },
  });
  if (r.estado !== 201) throw new Error(`No se pudo crear la subasta: ${r.estado} ${JSON.stringify(r.datos)}`);
  return r.datos;
}

export function conectar(base, token) {
  return new Promise((resolve, reject) => {
    const s = io(base, { transports: ['websocket'], auth: token ? { token } : {}, reconnectionDelay: 300, reconnectionDelayMax: 1000 });
    const t = setTimeout(() => reject(new Error('Tiempo de conexión agotado')), 5000);
    s.once('connect', () => { clearTimeout(t); resolve(s); });
    s.once('connect_error', (e) => { clearTimeout(t); reject(e); });
  });
}

export const emitir = (s, evento, datos) => new Promise((res) => s.emit(evento, datos, res));
export const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export function percentil(valores, p) {
  const o = [...valores].sort((a, b) => a - b);
  if (!o.length) return NaN;
  return o[Math.min(o.length - 1, Math.ceil((p / 100) * o.length) - 1)];
}

let fallos = 0;
export function verificar(condicion, descripcion) {
  console.log(`  ${condicion ? '✔' : '✘'} ${descripcion}`);
  if (!condicion) fallos += 1;
}
export function finalizar(nombre) {
  console.log(fallos === 0 ? `\n${nombre}: APROBADA` : `\n${nombre}: FALLIDA (${fallos} verificaciones)`);
  process.exit(fallos === 0 ? 0 : 1);
}
