// ASR-4 Seguridad: 401 sin token, 403 con rol incorrecto, vendedor no puede pujar en su subasta.
import { io } from 'socket.io-client';
import { api, crearSubasta, emitir, conectar, finalizar, login, url, verificar } from './comun.mjs';

console.log('ASR-4 · Prueba de seguridad\n');
const vendedor = await login('vendedor@spt.local');
const postor = await login('postor1@spt.local');
const admin = await login('admin@spt.local');
const s = await crearSubasta(vendedor.token);

let r = await api('POST', `/subastas/${s.id}/pujas`, { cuerpo: { monto: 200 } });
verificar(r.estado === 401, `Puja sin token → 401 (obtenido ${r.estado})`);

r = await api('POST', `/subastas/${s.id}/pujas`, { token: 'token.falso.123', cuerpo: { monto: 200 } });
verificar(r.estado === 401, `Puja con token inválido → 401 (obtenido ${r.estado})`);

r = await api('POST', '/subastas', { token: postor.token, cuerpo: { titulo: 'x', descripcion: 'y', precioBase: 1, incrementoMinimo: 1, duracionMinutos: 5 } });
verificar(r.estado === 403, `Postor intenta publicar una subasta → 403 (obtenido ${r.estado})`);

r = await api('POST', `/subastas/${s.id}/pujas`, { token: admin.token, cuerpo: { monto: 200 } });
verificar(r.estado === 403, `Administrador intenta pujar → 403 (obtenido ${r.estado})`);

r = await api('POST', `/subastas/${s.id}/pujas`, { token: vendedor.token, cuerpo: { monto: 200 } });
verificar(r.estado === 422 && r.datos?.motivo === 'VENDEDOR_NO_PUEDE_PUJAR',
  `Vendedor puja en su propia subasta → 422 VENDEDOR_NO_PUEDE_PUJAR (obtenido ${r.estado} ${r.datos?.motivo})`);

r = await api('POST', `/subastas/${s.id}/pujas`, { token: postor.token, cuerpo: { monto: 'cien' } });
verificar(r.estado === 400, `Entrada inválida (monto no numérico) → 400 (obtenido ${r.estado})`);

r = await api('POST', `/subastas/${s.id}/cancelar`, { token: postor.token });
verificar(r.estado === 403, `Postor intenta cancelar subasta ajena → 403 (obtenido ${r.estado})`);

// WebSocket: un espectador anónimo no puede pujar; un token inválido se desconecta.
const anonimo = await conectar(url(0));
const ack = await emitir(anonimo, 'pujar', { subastaId: s.id, monto: 500 });
verificar(ack?.aceptada === false && ack?.motivo === 'NO_AUTENTICADO', 'WebSocket: puja anónima rechazada (NO_AUTENTICADO)');
anonimo.close();

const desconectado = await new Promise((res) => {
  const c = io(url(0), { transports: ['websocket'], auth: { token: 'invalido' }, reconnection: false });
  c.on('disconnect', () => res(true));
  setTimeout(() => { c.close(); res(false); }, 3000);
});
verificar(desconectado, 'WebSocket: handshake con token inválido es desconectado');

const auditoria = await api('GET', `/subastas/${s.id}`);
verificar(auditoria.datos.totalPujas === 0, 'Ninguna de las pujas no autorizadas modificó la subasta');

finalizar('ASR-4 Seguridad');
