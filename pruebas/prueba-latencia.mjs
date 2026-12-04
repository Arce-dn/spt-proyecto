// ASR-1 Rendimiento: con C clientes conectados a la sala de una subasta, cada puja aceptada
// llega a todos los clientes en <= 1 s (p95). Los clientes se reparten entre instancias.
import { api, conectar, crearSubasta, emitir, esperar, finalizar, login, percentil, URLS, url, verificar } from './comun.mjs';

const C = Number(process.env.N_CLIENTES || 20);
const P = Number(process.env.N_PUJAS || 30);
console.log(`ASR-1 · Prueba de latencia (${C} clientes, ${P} pujas, instancias: ${URLS.join(' | ')})\n`);

const vendedor = await login('vendedor@spt.local');
const p1 = await login('postor1@spt.local');
const p2 = await login('postor2@spt.local');
const s = await crearSubasta(vendedor.token, { precioBase: 10, incrementoMinimo: 1 });

const envio = new Map();
const latencias = [];
const recibidos = new Map();
const clientes = [];
for (let i = 0; i < C; i++) {
  const c = await conectar(url(i));
  await emitir(c, 'unirse', { subastaId: s.id });
  c.on('puja_aceptada', (ev) => {
    const t = envio.get(ev.monto);
    if (t) latencias.push(performance.now() - t);
    recibidos.set(i, (recibidos.get(i) || 0) + 1);
  });
  clientes.push(c);
}

let monto = 10;
for (let k = 0; k < P; k++) {
  const quien = k % 2 === 0 ? p1 : p2;
  envio.set(monto, performance.now());
  const r = await api('POST', `/subastas/${s.id}/pujas`, { token: quien.token, cuerpo: { monto }, base: url(k) });
  if (r.estado !== 200) console.log('  puja rechazada inesperadamente', r.datos);
  monto += 1;
  await esperar(50);
}
await esperar(1500);

const p50 = percentil(latencias, 50), p95 = percentil(latencias, 95), max = Math.max(...latencias);
console.log(`  Entregas medidas: ${latencias.length} (esperadas ${C * P})`);
console.log(`  Latencia p50 = ${p50.toFixed(1)} ms · p95 = ${p95.toFixed(1)} ms · máx = ${max.toFixed(1)} ms\n`);
verificar(latencias.length === C * P, 'Todos los clientes recibieron todas las pujas');
verificar(p95 <= 1000, `p95 <= 1000 ms (obtenido ${p95.toFixed(1)} ms)`);
clientes.forEach((c) => c.close());
finalizar('ASR-1 Latencia');
