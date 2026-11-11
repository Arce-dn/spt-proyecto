// ASR-2 Consistencia: pujas simultáneas sobre el mismo bien.
// Uso: node concurrencia.mjs   (con el sistema levantado; SPT_URL opcional)
import { api, nuevaSubasta, postores, resultado, sesion } from './comun.mjs';

const N = Number(process.env.N ?? 20);

const vendedor = await sesion('vendedor@spt.test', 'Vendedor Demo', 'VENDEDOR');
const subasta = await nuevaSubasta(vendedor.token, `Prueba de concurrencia ${new Date().toISOString()}`);
const ps = await postores(N);
console.log(`Subasta ${subasta.id} creada (base $100, incremento $10). ${N} postores listos.\n`);

const pujar = (p, monto) =>
  api(`/subastas/${subasta.id}/pujas`, { method: 'POST', token: p.token, body: { monto } }).then((r) => ({ ...r.data, postorId: p.usuario.id, monto }));

// Ronda 1: los N postores pujan EXACTAMENTE el mismo monto al mismo tiempo.
const t0 = Date.now();
const ronda1 = await Promise.all(ps.map((p) => pujar(p, 100)));
const aceptadas1 = ronda1.filter((r) => r.aceptada);
console.log(`Ronda 1: ${N} pujas simultáneas de $100 -> ${aceptadas1.length} aceptada(s) en ${Date.now() - t0} ms`);
resultado('Ronda 1: solo una puja igual puede ganar', aceptadas1.length === 1);
resultado(
  'Ronda 1: las demás se rechazan con motivo',
  ronda1.filter((r) => !r.aceptada).every((r) => r.motivo === 'MONTO_INSUFICIENTE' || r.motivo === 'YA_VA_GANANDO'),
);

// Ronda 2: N pujas simultáneas con montos distintos, enviadas en orden aleatorio.
const montos = ps.map((_, i) => 110 + i * 10).sort(() => Math.random() - 0.5);
const ronda2 = await Promise.all(ps.map((p, i) => pujar(p, montos[i])));
const aceptadasResp = [...aceptadas1, ...ronda2.filter((r) => r.aceptada)];
console.log(`Ronda 2: ${N} pujas simultáneas con montos distintos -> ${ronda2.filter((r) => r.aceptada).length} aceptadas`);

// Verificación contra la fuente de verdad (historial de auditoría en PostgreSQL).
const historial = (await api(`/subastas/${subasta.id}/pujas`, { token: vendedor.token })).data;
const aceptadasBD = historial.filter((p) => p.estado === 'ACEPTADA');
const final = (await api(`/subastas/${subasta.id}`)).data.subasta;

resultado('Todas las pujas quedaron registradas (aceptadas + rechazadas)', historial.length === 2 * N, `${historial.length}/${2 * N}`);
resultado('Cero pujas aceptadas perdidas', aceptadasBD.length === aceptadasResp.length, `respuestas=${aceptadasResp.length}, BD=${aceptadasBD.length}`);
resultado('Sin duplicados', new Set(historial.map((p) => p.id)).size === historial.length);

let ordenOk = true;
for (let i = 1; i < aceptadasBD.length; i++) {
  if (aceptadasBD[i].monto < aceptadasBD[i - 1].monto + 10) ordenOk = false;
}
resultado('Orden total: cada puja aceptada supera a la anterior + incremento', ordenOk, aceptadasBD.map((p) => p.monto).join(' < '));

const ultima = aceptadasBD.at(-1);
resultado('Precio final = mayor puja aceptada', final.precioActual === ultima.monto, `$${final.precioActual}`);
resultado('Ganador provisional = autor de la mayor puja', final.ganadorId === ultima.postorId);
