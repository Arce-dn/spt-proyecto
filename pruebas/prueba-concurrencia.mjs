// ASR-2 Consistencia: pujas simultáneas sobre el mismo bien se procesan en orden total,
// sin duplicados ni pérdidas, y el precio final es la mayor puja aceptada.
import { api, crearSubasta, finalizar, login, registrar, URLS, url, verificar } from './comun.mjs';

const N = Number(process.env.N_POSTORES || 20);
console.log(`ASR-2 · Prueba de concurrencia (${N} postores, instancias: ${URLS.join(' | ')})\n`);

const vendedor = await login('vendedor@spt.local');
const postores = await Promise.all(Array.from({ length: N }, () => registrar('POSTOR')));

// Escenario A: N pujas simultáneas con el MISMO monto → exactamente una aceptada.
const a = await crearSubasta(vendedor.token, { precioBase: 100, incrementoMinimo: 5 });
const resA = await Promise.all(postores.map((p, i) =>
  api('POST', `/subastas/${a.id}/pujas`, { token: p.token, cuerpo: { monto: 100 }, base: url(i) })));
const aceptadasA = resA.filter((r) => r.estado === 200).length;
const rechazadasA = resA.filter((r) => r.estado === 422 && r.datos?.motivo === 'MONTO_INSUFICIENTE').length;
verificar(aceptadasA === 1, `Escenario A: ${N} pujas simultáneas de $100 → 1 aceptada (obtenido ${aceptadasA})`);
verificar(rechazadasA === N - 1, `Escenario A: ${N - 1} rechazadas con motivo MONTO_INSUFICIENTE (obtenido ${rechazadasA})`);

// Escenario B: N pujas simultáneas con montos distintos, repartidas entre instancias.
const b = await crearSubasta(vendedor.token, { precioBase: 100, incrementoMinimo: 1 });
const montos = postores.map((_, i) => 100 + ((i * 7) % N) * 3); // montos distintos y desordenados
const t0 = Date.now();
const resB = await Promise.all(postores.map((p, i) =>
  api('POST', `/subastas/${b.id}/pujas`, { token: p.token, cuerpo: { monto: montos[i] }, base: url(i) })));
const ms = Date.now() - t0;
const aceptadasB = resB.filter((r) => r.estado === 200).map((r) => r.datos);
const det = (await api('GET', `/subastas/${b.id}`)).datos;
const historial = [...det.historial].sort((x, y) => x.id - y.id);
const maxAceptada = Math.max(...aceptadasB.map((r) => r.precioActual));

verificar(resB.every((r) => r.estado === 200 || r.estado === 422), 'Escenario B: toda puja recibió respuesta (aceptada o rechazada con motivo)');
verificar(det.totalPujas === aceptadasB.length, `Escenario B: total de pujas en la subasta = pujas aceptadas (${det.totalPujas} = ${aceptadasB.length})`);
verificar(historial.length === aceptadasB.length, `Escenario B: ninguna puja aceptada se perdió (${historial.length} en historial)`);
verificar(new Set(historial.map((h) => h.id)).size === historial.length, 'Escenario B: sin pujas duplicadas');
verificar(historial.every((h, i) => i === 0 || h.monto >= historial[i - 1].monto + 1),
  'Escenario B: el historial está en orden total estrictamente creciente (respeta el incremento mínimo)');
verificar(det.precioActual === maxAceptada && det.precioActual === historial.at(-1).monto,
  `Escenario B: precio final ($${det.precioActual}) = mayor puja aceptada ($${maxAceptada})`);
console.log(`\n  Resultado B: ${aceptadasB.length} aceptadas, ${N - aceptadasB.length} rechazadas, ${ms} ms en total.`);

finalizar('ASR-2 Concurrencia');
