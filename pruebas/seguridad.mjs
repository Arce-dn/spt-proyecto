// ASR-4 Seguridad: 401 sin token, 403 por rol, vendedor no puede pujar, socket sin token rechazado.
import { io } from 'socket.io-client';
import { api, BASE, nuevaSubasta, resultado, sesion } from './comun.mjs';

const vendedor = await sesion('vendedor@spt.test', 'Vendedor Demo', 'VENDEDOR');
const postor = await sesion('postor1@spt.test', 'Postor Uno');
const subasta = await nuevaSubasta(vendedor.token, `Prueba de seguridad ${new Date().toISOString()}`);

let r = await api('/subastas', { method: 'POST', body: { titulo: 'x', precioBase: 1, incrementoMinimo: 1, duracionMinutos: 1 } });
resultado('Crear subasta sin token -> 401', r.status === 401, `HTTP ${r.status}`);

r = await api(`/subastas/${subasta.id}/pujas`, { method: 'POST', token: vendedor.token.slice(0, -3) + 'abc', body: { monto: 500 } });
resultado('Token alterado -> 401', r.status === 401, `HTTP ${r.status}`);

r = await api('/subastas', { method: 'POST', token: postor.token, body: { titulo: 'No permitido', precioBase: 1, incrementoMinimo: 1, duracionMinutos: 1 } });
resultado('Postor intenta publicar subasta -> 403', r.status === 403, `HTTP ${r.status}`);

r = await api(`/subastas/${subasta.id}/pujas`, { method: 'POST', token: vendedor.token, body: { monto: 500 } });
resultado('Vendedor intenta pujar en su subasta -> 403', r.status === 403, `HTTP ${r.status}`);

r = await api('/subastas', { method: 'POST', token: vendedor.token, body: { titulo: 'a', precioBase: -5, duracionMinutos: 0 } });
resultado('Datos inválidos (DTO) -> 400', r.status === 400, `HTTP ${r.status}`);

const rechazado = await new Promise((ok) => {
  const s = io(BASE, { transports: ['websocket'], reconnection: false });
  s.on('error_autenticacion', () => ok(true));
  s.on('disconnect', () => ok(true));
  setTimeout(() => ok(false), 3000);
});
resultado('WebSocket sin token -> desconectado en el handshake', rechazado);
