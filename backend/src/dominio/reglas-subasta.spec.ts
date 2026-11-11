/**
 * Pruebas unitarias del dominio (sin dependencias externas).
 * Ejecutar: npm test   (usa el ejecutor nativo node:test)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SubastaParaPuja,
  validarPuja,
  montoMinimo,
  estadoDeCierre,
  puedeTransitar,
  puedeCancelar,
} from './reglas-subasta';

const ahora = new Date('2026-10-30T15:00:00Z');
const base = (cambios: Partial<SubastaParaPuja> = {}): SubastaParaPuja => ({
  estado: 'ACTIVA',
  vendedorId: 1,
  precioActual: 100,
  incrementoMinimo: 10,
  ganadorId: null,
  fechaFin: new Date('2026-10-30T16:00:00Z'),
  ...cambios,
});

test('primera puja: se acepta si monto >= precio base', () => {
  assert.deepEqual(validarPuja(base(), 2, 100, ahora), { ok: true });
});

test('primera puja por debajo del precio base se rechaza', () => {
  const r = validarPuja(base(), 2, 99.99, ahora);
  assert.equal(r.ok, false);
  assert.equal((r as any).motivo, 'MONTO_INSUFICIENTE');
});

test('con pujas previas exige precio actual + incremento', () => {
  const s = base({ ganadorId: 3, precioActual: 150 });
  assert.equal(montoMinimo(s), 160);
  assert.equal((validarPuja(s, 2, 159.99, ahora) as any).motivo, 'MONTO_INSUFICIENTE');
  assert.deepEqual(validarPuja(s, 2, 160, ahora), { ok: true });
});

test('decimales: 0.1 + 0.2 no provoca rechazos falsos', () => {
  const s = base({ ganadorId: 3, precioActual: 0.1, incrementoMinimo: 0.2 });
  assert.deepEqual(validarPuja(s, 2, 0.3, ahora), { ok: true });
});

test('el vendedor no puede pujar en su propia subasta (ASR-4)', () => {
  assert.equal((validarPuja(base(), 1, 500, ahora) as any).motivo, 'PUJA_PROPIA');
});

test('el ganador provisional no puede superarse a sí mismo', () => {
  assert.equal((validarPuja(base({ ganadorId: 2 }), 2, 500, ahora) as any).motivo, 'YA_VA_GANANDO');
});

test('subasta no activa o vencida rechaza pujas', () => {
  assert.equal((validarPuja(base({ estado: 'ADJUDICADA' }), 2, 500, ahora) as any).motivo, 'SUBASTA_NO_ACTIVA');
  const vencida = base({ fechaFin: new Date('2026-10-30T15:00:00Z') });
  assert.equal((validarPuja(vencida, 2, 500, ahora) as any).motivo, 'SUBASTA_VENCIDA');
});

test('montos inválidos', () => {
  for (const m of [0, -5, NaN, Infinity, 100.001]) {
    assert.equal((validarPuja(base(), 2, m, ahora) as any).motivo, 'MONTO_INVALIDO', `monto ${m}`);
  }
});

test('máquina de estados: cierre y transiciones válidas (ASR-5)', () => {
  assert.equal(estadoDeCierre(null), 'DESIERTA');
  assert.equal(estadoDeCierre(7), 'ADJUDICADA');
  assert.ok(puedeTransitar('PROGRAMADA', 'ACTIVA'));
  assert.ok(puedeTransitar('ACTIVA', 'ADJUDICADA'));
  assert.ok(!puedeTransitar('ADJUDICADA', 'ACTIVA'), 'no se puede reabrir');
  assert.ok(!puedeTransitar('ADJUDICADA', 'ADJUDICADA'), 'no se adjudica dos veces');
});

test('solo se cancela una subasta sin pujas', () => {
  assert.ok(puedeCancelar({ estado: 'ACTIVA', ganadorId: null }));
  assert.ok(!puedeCancelar({ estado: 'ACTIVA', ganadorId: 4 }));
  assert.ok(!puedeCancelar({ estado: 'DESIERTA', ganadorId: null }));
});
