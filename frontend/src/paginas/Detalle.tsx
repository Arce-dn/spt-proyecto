import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, dinero, ErrorApi, fechaHora, ResultadoPuja, SubastaDetalle } from '../api';
import { EstadoBadge, Imagen, useAviso } from '../componentes/comunes';
import { formatoRestante, useAhoraServidor, useSesion } from '../sesion';

interface EventoPuja {
  subastaId: number; pujaId: number; monto: number; postorId: number; postorNombre: string;
  precioActual: number; pujaMinima: number; totalPujas: number; fechaFin: string; version: number; creadoEn: string;
}
interface EventoEstado { subastaId: number; estado: SubastaDetalle['estado']; ganadorId: number | null; ganadorNombre: string | null; fechaFin: string }

export default function Detalle() {
  const { id } = useParams();
  const subastaId = Number(id);
  const { socket, usuario, conectado } = useSesion();
  const ahora = useAhoraServidor();
  const avisar = useAviso();
  const [s, setS] = useState<SubastaDetalle | null>(null);
  const [error, setError] = useState('');
  const [monto, setMonto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);
  const [destello, setDestello] = useState(false);
  const montoEditado = useRef(false);

  const aplicarDetalle = useCallback((d: SubastaDetalle) => {
    setS(d);
    if (!montoEditado.current) setMonto(d.pujaMinima.toFixed(2));
  }, []);

  // Unirse a la sala; al reconectar se vuelve a unir y resincroniza el estado desde el servidor.
  useEffect(() => {
    const unirse = () => socket.emit('unirse', { subastaId }, (r: { ok: boolean; subasta?: SubastaDetalle; mensaje?: string }) => {
      if (r.ok && r.subasta) aplicarDetalle(r.subasta); else setError(r.mensaje || 'Subasta no encontrada.');
    });
    api<SubastaDetalle>(`/subastas/${subastaId}`).then(aplicarDetalle).catch((e) => setError(e.message));
    if (socket.connected) unirse();
    socket.on('connect', unirse);
    return () => { socket.off('connect', unirse); if (socket.connected) socket.emit('salir', { subastaId }); };
  }, [socket, subastaId, aplicarDetalle]);

  useEffect(() => {
    const alPujar = (ev: EventoPuja) => {
      if (ev.subastaId !== subastaId) return;
      setS((prev) => {
        if (!prev || ev.version <= prev.version) return prev;
        return {
          ...prev,
          precioActual: ev.precioActual, pujaMinima: ev.pujaMinima, totalPujas: ev.totalPujas, fechaFin: ev.fechaFin,
          version: ev.version, ganadorProvisionalId: ev.postorId, ganadorProvisional: ev.postorNombre,
          historial: [{ id: ev.pujaId, monto: ev.monto, postorId: ev.postorId, postor: ev.postorNombre, creadoEn: ev.creadoEn }, ...prev.historial].slice(0, 50),
        };
      });
      if (!montoEditado.current) setMonto(ev.pujaMinima.toFixed(2));
      setDestello(true);
      setTimeout(() => setDestello(false), 900);
    };
    const alCambiarEstado = (ev: EventoEstado) => {
      if (ev.subastaId !== subastaId) return;
      setS((prev) => (prev ? { ...prev, estado: ev.estado, fechaFin: ev.fechaFin } : prev));
      if (ev.estado === 'ADJUDICADA') avisar(`Subasta adjudicada a ${ev.ganadorNombre}.`, 'ok');
      if (ev.estado === 'DESIERTA') avisar('La subasta cerró sin pujas.', 'info');
    };
    socket.on('puja_aceptada', alPujar);
    socket.on('estado_subasta', alCambiarEstado);
    return () => { socket.off('puja_aceptada', alPujar); socket.off('estado_subasta', alCambiarEstado); };
  }, [socket, subastaId, avisar]);

  if (error) return <main className="contenedor"><p className="vacio">{error} <Link to="/">Volver al catálogo</Link></p></main>;
  if (!s) return <main className="contenedor"><p className="vacio">Cargando subasta…</p></main>;

  const restante = new Date(s.fechaFin).getTime() - ahora;
  const esVendedor = usuario?.id === s.vendedorId;
  const puedePujar = s.estado === 'ACTIVA' && restante > 0 && usuario && usuario.rol !== 'ADMIN' && !esVendedor;
  const soyLider = usuario && s.ganadorProvisionalId === usuario.id;
  const puedeCancelar = (esVendedor || usuario?.rol === 'ADMIN') && s.totalPujas === 0 && ['ACTIVA', 'PROGRAMADA'].includes(s.estado);

  const pujar = (e: FormEvent) => {
    e.preventDefault();
    const valor = Number(monto);
    if (!Number.isFinite(valor) || valor <= 0) { setResultado({ ok: false, texto: 'Ingrese un monto válido.' }); return; }
    setEnviando(true);
    setResultado(null);
    socket.timeout(8000).emit('pujar', { subastaId, monto: valor }, (err: Error | null, r: ResultadoPuja) => {
      setEnviando(false);
      if (err) { setResultado({ ok: false, texto: 'Sin respuesta del servidor; verifique su conexión.' }); return; }
      setResultado({ ok: r.aceptada, texto: r.aceptada ? `¡Puja de ${dinero(valor)} aceptada! Usted va ganando.` : r.mensaje });
      montoEditado.current = false;
      setMonto(r.pujaMinima.toFixed(2));
    });
  };

  const cancelar = async () => {
    if (!window.confirm('¿Cancelar esta subasta? Esta acción no se puede deshacer.')) return;
    try { aplicarDetalle(await api<SubastaDetalle>(`/subastas/${s.id}/cancelar`, { metodo: 'POST' })); avisar('Subasta cancelada.', 'ok'); }
    catch (e) { avisar((e as ErrorApi).message, 'error'); }
  };

  return (
    <main className="contenedor">
      <Link to="/" className="volver">← Volver al catálogo</Link>
      <div className="detalle">
        <section>
          <Imagen s={s} grande />
          <div className="panel">
            <div className="fila-entre"><span className="categoria">{s.categoria}</span><EstadoBadge estado={s.estado} /></div>
            <h1>{s.titulo}</h1>
            <p className="descripcion">{s.descripcion}</p>
            <dl className="datos">
              <dt>Vendedor</dt><dd>{s.vendedor}</dd>
              <dt>Precio base</dt><dd>{dinero(s.precioBase)}</dd>
              <dt>Incremento mínimo</dt><dd>{dinero(s.incrementoMinimo)}</dd>
              <dt>Inicio</dt><dd>{fechaHora(s.fechaInicio)}</dd>
              <dt>Cierre</dt><dd>{fechaHora(s.fechaFin)}</dd>
            </dl>
            {puedeCancelar && <button className="boton boton-peligro" onClick={cancelar}>Cancelar subasta</button>}
          </div>
        </section>

        <aside>
          <div className={`panel sala ${destello ? 'destello' : ''}`}>
            <div className="fila-entre">
              <span className="etiqueta">{s.totalPujas ? 'Puja más alta' : 'Precio base'}</span>
              <span className={`punto ${conectado ? 'punto-ok' : 'punto-error'}`} title={conectado ? 'En vivo' : 'Reconectando…'} />
            </div>
            <div className="precio-grande">{dinero(s.precioActual)}</div>
            <div className="lider">
              {s.ganadorProvisional ? <>Va ganando: <strong>{soyLider ? 'Usted' : s.ganadorProvisional}</strong></> : 'Aún no hay pujas'}
              {' · '}{s.totalPujas} {s.totalPujas === 1 ? 'puja' : 'pujas'}
            </div>

            {s.estado === 'ACTIVA' && (
              <div className={`cuenta ${restante < 60_000 ? 'urgente' : ''}`}>
                <span className="etiqueta">Tiempo restante</span>
                <strong>{formatoRestante(restante)}</strong>
              </div>
            )}
            {s.estado === 'PROGRAMADA' && (
              <div className="cuenta"><span className="etiqueta">Inicia en</span><strong>{formatoRestante(new Date(s.fechaInicio).getTime() - ahora)}</strong></div>
            )}
            {s.estado === 'ADJUDICADA' && <div className="resultado-final ok">Adjudicada a {soyLider ? 'usted' : s.ganadorProvisional} por {dinero(s.precioActual)}</div>}
            {s.estado === 'DESIERTA' && <div className="resultado-final">Subasta desierta: cerró sin pujas.</div>}
            {s.estado === 'CANCELADA' && <div className="resultado-final">Subasta cancelada.</div>}

            {puedePujar && (
              <form onSubmit={pujar} className="form-puja">
                <label htmlFor="monto">Su puja (mínimo {dinero(s.pujaMinima)})</label>
                <div className="fila">
                  <span className="prefijo">$</span>
                  <input id="monto" type="number" step="0.01" min={s.pujaMinima} value={monto}
                    onChange={(e) => { montoEditado.current = true; setMonto(e.target.value); }} />
                </div>
                <div className="rapidos">
                  {[1, 2, 5].map((k) => {
                    const v = s.pujaMinima + s.incrementoMinimo * (k - 1);
                    return <button type="button" key={k} onClick={() => { montoEditado.current = true; setMonto(v.toFixed(2)); }}>{dinero(v)}</button>;
                  })}
                </div>
                <button className="boton boton-acento boton-ancho" disabled={enviando || !conectado}>
                  {enviando ? 'Enviando…' : soyLider ? 'Ya va ganando' : 'Pujar ahora'}
                </button>
              </form>
            )}
            {!usuario && s.estado === 'ACTIVA' && <p className="nota"><Link to="/ingresar">Inicie sesión</Link> para pujar.</p>}
            {esVendedor && s.estado === 'ACTIVA' && <p className="nota">Usted es el vendedor: no puede pujar en su propia subasta.</p>}
            {resultado && <div className={`resultado ${resultado.ok ? 'ok' : 'error'}`}>{resultado.texto}</div>}
          </div>

          <div className="panel">
            <h2>Historial de pujas</h2>
            {s.historial.length === 0 ? <p className="nota">Sin pujas todavía.</p> : (
              <ol className="historial">
                {s.historial.map((p, i) => (
                  <li key={p.id} className={i === 0 ? 'primera' : ''}>
                    <span>{usuario?.id === p.postorId ? 'Usted' : p.postor}</span>
                    <strong>{dinero(p.monto)}</strong>
                    <time>{new Date(p.creadoEn).toLocaleTimeString('es-SV')}</time>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
