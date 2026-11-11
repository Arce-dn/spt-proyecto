// Utilidades compartidas por los scripts de prueba.
export const BASE = process.env.SPT_URL ?? 'http://localhost:8080';
export const CLAVE = 'spt12345';

export async function api(ruta, { method = 'GET', body, token } = {}) {
  const r = await fetch(BASE + '/api' + ruta, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, data };
}

/** Inicia sesión; si el usuario no existe lo registra. */
export async function sesion(email, nombre, rol = 'POSTOR') {
  let r = await api('/auth/login', { method: 'POST', body: { email, password: CLAVE } });
  if (r.status === 200) return r.data;
  r = await api('/auth/registro', { method: 'POST', body: { nombre, email, password: CLAVE, rol } });
  if (!r.data.token) throw new Error(`No se pudo crear ${email}: ${JSON.stringify(r.data)}`);
  return r.data;
}

export async function postores(n, prefijo = 'carga') {
  const lista = [];
  for (let i = 1; i <= n; i++) {
    const id = String(i).padStart(2, '0');
    lista.push(await sesion(`${prefijo}${id}@spt.test`, `Postor ${prefijo} ${id}`));
  }
  return lista;
}

export async function nuevaSubasta(tokenVendedor, titulo, extra = {}) {
  const r = await api('/subastas', {
    method: 'POST',
    token: tokenVendedor,
    body: { titulo, precioBase: 100, incrementoMinimo: 10, duracionMinutos: 10, ...extra },
  });
  if (r.status !== 201) throw new Error('No se pudo crear la subasta: ' + JSON.stringify(r.data));
  return r.data;
}

export function resultado(nombre, ok, detalle = '') {
  console.log(`${ok ? 'PASA ' : 'FALLA'} | ${nombre}${detalle ? ' — ' + detalle : ''}`);
  if (!ok) process.exitCode = 1;
  return ok;
}

export function percentil(valores, p) {
  const v = [...valores].sort((a, b) => a - b);
  return v[Math.min(v.length - 1, Math.ceil((p / 100) * v.length) - 1)];
}
