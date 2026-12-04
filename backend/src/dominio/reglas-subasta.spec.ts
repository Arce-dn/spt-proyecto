import {
  EstadoSubasta, MotivoRechazo, Rol, calcularNuevaFechaFin, evaluarPuja, puedeTransitar, pujaMinima,
} from './reglas-subasta';

const ahora = new Date('2026-12-04T10:00:00Z');
const base = {
  estado: EstadoSubasta.ACTIVA,
  vendedorId: 1,
  precioBase: 100,
  precioActual: 100,
  incrementoMinimo: 5,
  ganadorProvisionalId: null as number | null,
  fechaFin: new Date('2026-12-04T11:00:00Z'),
};

describe('Reglas de la subasta', () => {
  it('sin pujas, la mínima es el precio base', () => {
    expect(pujaMinima(base)).toBe(100);
  });

  it('con pujas, la mínima es precio actual + incremento', () => {
    expect(pujaMinima({ ...base, precioActual: 120.1, ganadorProvisionalId: 2 })).toBe(125.1);
  });

  it('acepta una puja válida', () => {
    expect(evaluarPuja(base, 2, Rol.POSTOR, 100, ahora)).toBeNull();
  });

  it('rechaza la puja del vendedor en su propia subasta', () => {
    expect(evaluarPuja(base, 1, Rol.VENDEDOR, 200, ahora)).toBe(MotivoRechazo.VENDEDOR_NO_PUEDE_PUJAR);
  });

  it('rechaza montos insuficientes', () => {
    const s = { ...base, precioActual: 150, ganadorProvisionalId: 3 };
    expect(evaluarPuja(s, 2, Rol.POSTOR, 154.99, ahora)).toBe(MotivoRechazo.MONTO_INSUFICIENTE);
    expect(evaluarPuja(s, 2, Rol.POSTOR, 155, ahora)).toBeNull();
  });

  it('rechaza pujas en subastas no activas o vencidas', () => {
    expect(evaluarPuja({ ...base, estado: EstadoSubasta.PROGRAMADA }, 2, Rol.POSTOR, 100, ahora)).toBe(MotivoRechazo.SUBASTA_NO_ACTIVA);
    expect(evaluarPuja({ ...base, fechaFin: ahora }, 2, Rol.POSTOR, 100, ahora)).toBe(MotivoRechazo.SUBASTA_VENCIDA);
  });

  it('rechaza que el mejor postor se supere a sí mismo y que el administrador puje', () => {
    expect(evaluarPuja({ ...base, ganadorProvisionalId: 2 }, 2, Rol.POSTOR, 500, ahora)).toBe(MotivoRechazo.YA_ES_MEJOR_POSTOR);
    expect(evaluarPuja(base, 9, Rol.ADMIN, 500, ahora)).toBe(MotivoRechazo.ROL_NO_PERMITIDO);
  });

  it('respeta la máquina de estados', () => {
    expect(puedeTransitar(EstadoSubasta.ACTIVA, EstadoSubasta.CERRADA)).toBe(true);
    expect(puedeTransitar(EstadoSubasta.CERRADA, EstadoSubasta.ADJUDICADA)).toBe(true);
    expect(puedeTransitar(EstadoSubasta.ADJUDICADA, EstadoSubasta.ACTIVA)).toBe(false);
    expect(puedeTransitar(EstadoSubasta.ACTIVA, EstadoSubasta.ADJUDICADA)).toBe(false);
  });

  it('extiende el cierre si la puja llega en la ventana final', () => {
    const fin = new Date(ahora.getTime() + 10_000);
    expect(calcularNuevaFechaFin(fin, ahora, 30, 30).getTime()).toBe(ahora.getTime() + 30_000);
    const lejano = new Date(ahora.getTime() + 600_000);
    expect(calcularNuevaFechaFin(lejano, ahora, 30, 30)).toBe(lejano);
  });
});
