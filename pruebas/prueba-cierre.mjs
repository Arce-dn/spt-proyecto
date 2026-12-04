// ASR-5 Cierre fiable: la subasta se cierra al vencer su plazo (tolerancia ±1 s) y se adjudica
// exactamente una vez, incluso si la aplicación se reinicia cerca del vencimiento.
// Opcional: REINICIO_DETENER y REINICIO_INICIAR con los comandos para detener/iniciar la aplicación,
//   p. ej. REINICIO_DETENER="docker compose stop app-1 app-2" REINICIO_INICIAR="docker compose start app-1 app-2"
import { execSync } from 'node:child_process';
import { api, conectar, crearSubasta, emitir, esperar, finalizar, login, url, verificar } from './comun.mjs';

console.log('ASR-5 · Prueba de cierre y adjudicación\n');
const vendedor = await login('vendedor@spt.local');
const p1 = await login('postor1@spt.local');
const p2 = await login('postor2@spt.local');

async function notificacionesDe(token, subastaId, tipo) {
  const r = await api('GET', '/notificaciones', { token });
  return r.datos.filter((n) => n.subastaId === subastaId && n.tipo === tipo).length;
}

// --- Escenario 1: cierre normal con ganador ---
const s1 = await crearSubasta(vendedor.token, { duracionMinutos: 0.5 });
const espectador = await conectar(url(1));
await emitir(espectador, 'unirse', { subastaId: s1.id });
await api('POST', `/subastas/${s1.id}/pujas`, { token: p1.token, cuerpo: { monto: 100 } });
const r2 = await api('POST', `/subastas/${s1.id}/pujas`, { token: p2.token, cuerpo: { monto: 110 } });
const fin1 = new Date(r2.datos.fechaFin).getTime();
console.log(`  Subasta ${s1.id}: vence ${new Date(fin1).toISOString()} (espere ~${Math.round((fin1 - Date.now()) / 1000)} s)`);
const ev = await new Promise((res) => {
  espectador.on('estado_subasta', (e) => { if (e.subastaId === s1.id) res({ ...e, recibido: Date.now() }); });
  setTimeout(() => res(null), fin1 - Date.now() + 10_000);
});
verificar(ev?.estado === 'ADJUDICADA', `Escenario 1: estado final ADJUDICADA (obtenido ${ev?.estado})`);
const desfase = ev ? ev.recibido - fin1 : NaN;
verificar(Math.abs(desfase) <= 1500, `Escenario 1: cierre notificado ${desfase} ms después del vencimiento (tolerancia ±1 s + red)`);
verificar(await notificacionesDe(p2.token, s1.id, 'SUBASTA_GANADA') === 1, 'Escenario 1: el ganador recibió exactamente una notificación SUBASTA_GANADA');
verificar(await notificacionesDe(p1.token, s1.id, 'PUJA_SUPERADA') === 1, 'Escenario 1: el postor superado recibió la notificación PUJA_SUPERADA');
const rTarde = await api('POST', `/subastas/${s1.id}/pujas`, { token: p1.token, cuerpo: { monto: 500 } });
verificar(rTarde.estado === 422, 'Escenario 1: una puja posterior al cierre es rechazada');
espectador.close();

// --- Escenario 2: subasta sin pujas → DESIERTA ---
const s2 = await crearSubasta(vendedor.token, { duracionMinutos: 0.5 });
await esperar(new Date(s2.fechaFin).getTime() - Date.now() + 2500);
const d2 = (await api('GET', `/subastas/${s2.id}`)).datos;
verificar(d2.estado === 'DESIERTA', `Escenario 2: subasta sin pujas cierra como DESIERTA (obtenido ${d2.estado})`);

// --- Escenario 3: reinicio de la aplicación durante el vencimiento ---
if (process.env.REINICIO_DETENER && process.env.REINICIO_INICIAR) {
  const s3 = await crearSubasta(vendedor.token, { duracionMinutos: 0.5 });
  const r3 = await api('POST', `/subastas/${s3.id}/pujas`, { token: p1.token, cuerpo: { monto: 150 } });
  const fin3 = new Date(r3.datos.fechaFin).getTime();
  console.log('  Escenario 3: deteniendo la aplicación…');
  execSync(process.env.REINICIO_DETENER, { stdio: 'inherit' });
  await esperar(Math.max(0, fin3 - Date.now()) + 3000);
  console.log('  Escenario 3: la subasta venció con la aplicación detenida; iniciando de nuevo…');
  execSync(process.env.REINICIO_INICIAR, { stdio: 'inherit' });
  let d3 = null;
  for (let k = 0; k < 60; k++) {
    try { d3 = (await api('GET', `/subastas/${s3.id}`)).datos; if (d3?.estado && d3.estado !== 'ACTIVA') break; } catch { /* aún iniciando */ }
    await esperar(1000);
  }
  await esperar(1500);
  verificar(d3?.estado === 'ADJUDICADA', `Escenario 3: tras el reinicio la subasta quedó ADJUDICADA (obtenido ${d3?.estado})`);
  verificar(await notificacionesDe(p1.token, s3.id, 'SUBASTA_GANADA') === 1, 'Escenario 3: adjudicación única (una sola notificación al ganador)');
} else {
  console.log('  (Escenario 3 omitido: defina REINICIO_DETENER y REINICIO_INICIAR para probar el reinicio)');
}

finalizar('ASR-5 Cierre');
