// ASR-1 Rendimiento: tiempo desde que se envía una puja hasta que la reciben todos los espectadores.
// Uso: node latencia.mjs   (ESPECTADORES y PUJAS configurables por variable de entorno)
import { io } from 'socket.io-client';
import { BASE, nuevaSubasta, percentil, postores, resultado, sesion } from './comun.mjs';

const ESPECTADORES = Number(process.env.ESPECTADORES ?? 20);
const PUJAS = Number(process.env.PUJAS ?? 30);

const vendedor = await sesion('vendedor@spt.test', 'Vendedor Demo', 'VENDEDOR');
const subasta = await nuevaSubasta(vendedor.token, `Prueba de latencia ${new Date().toISOString()}`, { incrementoMinimo: 1 });
const espectadores = await postores(ESPECTADORES, 'espectador');
const [pujadorA, pujadorB] = await postores(2, 'pujador');

const conectar = (token) =>
  new Promise((ok, mal) => {
    const s = io(BASE, { transports: ['websocket'], auth: { token } });
    s.on('connect', () => s.emit('unirse', { subastaId: subasta.id }, () => ok(s)));
    s.on('connect_error', mal);
  });

const enviadas = new Map(); // monto -> instante de envío
const latencias = [];
const sockets = await Promise.all(espectadores.map((e) => conectar(e.token)));
for (const s of sockets) {
  s.on('puja:aceptada', (e) => {
    const t = enviadas.get(e.precioActual);
    if (t) latencias.push(performance.now() - t);
  });
}
const a = await conectar(pujadorA.token);
const b = await conectar(pujadorB.token);
console.log(`${ESPECTADORES} espectadores conectados a la subasta ${subasta.id}. Enviando ${PUJAS} pujas…`);

for (let i = 0; i < PUJAS; i++) {
  const monto = 100 + i; // base 100, incremento 1
  enviadas.set(monto, performance.now());
  await new Promise((ok) => (i % 2 === 0 ? a : b).emit('pujar', { subastaId: subasta.id, monto }, ok));
  await new Promise((r) => setTimeout(r, 100));
}
await new Promise((r) => setTimeout(r, 1500));

const esperadas = ESPECTADORES * PUJAS;
const p50 = percentil(latencias, 50).toFixed(1);
const p95 = percentil(latencias, 95);
console.log(`Entregas: ${latencias.length}/${esperadas} · p50 ${p50} ms · p95 ${p95.toFixed(1)} ms · máx ${Math.max(...latencias).toFixed(1)} ms`);
resultado('Todos los espectadores recibieron todas las pujas', latencias.length === esperadas);
resultado('ASR-1: p95 <= 1000 ms', p95 <= 1000, `${p95.toFixed(1)} ms`);

[...sockets, a, b].forEach((s) => s.disconnect());
