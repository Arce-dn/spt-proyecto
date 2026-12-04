// ASR-3 Disponibilidad: si la instancia que atiende a un cliente falla durante una subasta,
// el cliente se reconecta (a través del proxy) en <= 5 s y recupera el estado vigente
// sin perder pujas confirmadas.
// Requiere: SPT_URLS apuntando al proxy (Nginx) y CAIDA_CMD con el comando que detiene una instancia,
//   p. ej. CAIDA_CMD="docker compose stop app-1"; opcional RECUPERAR_CMD="docker compose start app-1".
import { execSync } from 'node:child_process';
import { api, conectar, crearSubasta, emitir, esperar, finalizar, login, url, verificar } from './comun.mjs';

if (!process.env.CAIDA_CMD) {
  console.log('Defina CAIDA_CMD con el comando que detiene la instancia (p. ej. "docker compose stop app-1").');
  process.exit(2);
}
console.log('ASR-3 · Prueba de reconexión ante caída de una instancia\n');
const vendedor = await login('vendedor@spt.local');
const p1 = await login('postor1@spt.local');
const p2 = await login('postor2@spt.local');
const s = await crearSubasta(vendedor.token);

const cliente = await conectar(url(0), p1.token);
await emitir(cliente, 'unirse', { subastaId: s.id });
await api('POST', `/subastas/${s.id}/pujas`, { token: p1.token, cuerpo: { monto: 100 } });

let tCaida = 0;
const reconectado = new Promise((res) => {
  cliente.io.on('reconnect', async () => {
    const r = await emitir(cliente, 'unirse', { subastaId: s.id }); // resincronización del estado
    res({ ms: Date.now() - tCaida, estado: r.subasta });
  });
});
cliente.on('disconnect', () => { if (!tCaida) tCaida = Date.now(); });

console.log('  Deteniendo la instancia que atiende al cliente…');
execSync(process.env.CAIDA_CMD, { stdio: 'inherit' });
// Mientras el cliente está desconectado, otra persona puja por la instancia sobreviviente.
let confirmada = null;
for (let k = 0; k < 20 && !confirmada; k++) {
  const r = await api('POST', `/subastas/${s.id}/pujas`, { token: p2.token, cuerpo: { monto: 120 } });
  if (r.estado === 200) confirmada = r.datos; else await esperar(250);
}
const r = await Promise.race([reconectado, esperar(10_000).then(() => null)]);
verificar(!!confirmada, 'La instancia sobreviviente siguió aceptando pujas durante la falla');
verificar(r !== null && r.ms <= 5000, `El cliente se reconectó en ${r?.ms ?? '∞'} ms (≤ 5000 ms)`);
verificar(r?.estado?.precioActual === 120 && r?.estado?.totalPujas === 2,
  `Estado recuperado: precio $${r?.estado?.precioActual}, ${r?.estado?.totalPujas} pujas (ninguna confirmada se perdió)`);

const recibida = new Promise((res) => cliente.once('puja_aceptada', (e) => res(e.monto)));
await api('POST', `/subastas/${s.id}/pujas`, { token: p1.token, cuerpo: { monto: 130 } });
verificar(await Promise.race([recibida, esperar(3000).then(() => null)]) === 130, 'Tras reconectar, el cliente vuelve a recibir pujas en tiempo real');
cliente.close();
if (process.env.RECUPERAR_CMD) execSync(process.env.RECUPERAR_CMD, { stdio: 'inherit' });
finalizar('ASR-3 Reconexión');
