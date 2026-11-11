import React, { useEffect, useRef, useState } from 'react';
import { api, dinero, emitir, ETIQUETA_ESTADO, obtenerSocket, tiempoRestante } from '../servicios.js';

/**
 * Sala de subasta en vivo — CU-03 Pujar en tiempo real.
 * - Al entrar (y al RECONECTAR) pide al servidor el estado vigente: ASR-3.
 * - Recibe "puja:aceptada" de cualquier réplica (Redis Pub/Sub): ASR-1.
 * - La cuenta regresiva usa la hora del servidor (desfase), no la del cliente.
 */
export default function Sala({ id, usuario, volver }) {
  const [subasta, setSubasta] = useState(null);
  const [pujas, setPujas] = useState([]);
  const [monto, setMonto] = useState('');
  const [aviso, setAviso] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [instancia, setInstancia] = useState('');
  const [, setTic] = useState(0);
  const desfase = useRef(0); // horaServidor - horaCliente
  const ultimaVersion = useRef(-1);
  const [destello, setDestello] = useState(false);

  function aplicarEstado(estado) {
    desfase.current = new Date(estado.horaServidor).getTime() - Date.now();
    ultimaVersion.current = estado.subasta.version;
    setSubasta(estado.subasta);
    setPujas(estado.pujas);
    setMonto((m) => (m === '' || Number(m) < estado.subasta.montoMinimo ? String(estado.subasta.montoMinimo) : m));
  }

  useEffect(() => {
    const socket = obtenerSocket();
    let activo = true;

    async function unirse() {
      try {
        const r = await emitir('unirse', { subastaId: id });
        if (!activo) return;
        if (r.ok) {
          aplicarEstado(r);
          setInstancia(r.instancia);
        } else setAviso({ tipo: 'error', texto: r.mensaje });
      } catch {
        // Sin socket todavía: se carga por REST y se reintenta al conectar.
        api('/subastas/' + id).then((e) => activo && aplicarEstado(e)).catch(() => {});
      }
    }

    function alPujaAceptada(e) {
      if (e.subastaId !== id || e.version <= ultimaVersion.current) return; // ignora duplicados/atrasados
      ultimaVersion.current = e.version;
      setSubasta((s) => s && { ...s, precioActual: e.precioActual, montoMinimo: e.montoMinimo, ganadorId: e.ganadorId, ganador: e.ganador, version: e.version });
      setPujas((p) => [e.puja, ...p].slice(0, 20));
      setMonto((m) => (Number(m) < e.montoMinimo ? String(e.montoMinimo) : m));
      setDestello(true);
      setTimeout(() => setDestello(false), 600);
    }

    function alCerrar(e) {
      if (e.subastaId !== id) return;
      setSubasta((s) => s && { ...s, estado: e.estado, ganador: e.ganador, ganadorId: e.ganadorId, precioActual: e.precioFinal });
    }

    function alEstado(e) {
      if (e.subasta.id === id) aplicarEstado(e);
    }

    unirse();
    socket?.on('connect', unirse); // reconexión: resincroniza desde la base de datos
    socket?.on('puja:aceptada', alPujaAceptada);
    socket?.on('subasta:cerrada', alCerrar);
    socket?.on('subasta:estado', alEstado);
    const reloj = setInterval(() => setTic((t) => t + 1), 250);

    return () => {
      activo = false;
      clearInterval(reloj);
      socket?.off('connect', unirse);
      socket?.off('puja:aceptada', alPujaAceptada);
      socket?.off('subasta:cerrada', alCerrar);
      socket?.off('subasta:estado', alEstado);
      if (socket?.connected) socket.emit('salir', { subastaId: id });
    };
  }, [id]);

  async function pujar(e) {
    e.preventDefault();
    setEnviando(true);
    setAviso(null);
    try {
      const r = await emitir('pujar', { subastaId: id, monto: Number(monto) });
      setAviso(r.aceptada ? { tipo: 'ok', texto: `Puja aceptada por ${dinero(r.precioActual)}` } : { tipo: 'error', texto: r.mensaje });
      if (!r.aceptada && r.montoMinimo) setMonto(String(r.montoMinimo));
    } catch (err) {
      setAviso({ tipo: 'error', texto: err.message });
    } finally {
      setEnviando(false);
    }
  }

  if (!subasta) return <p className="tenue">Cargando subasta…</p>;

  const restante = new Date(subasta.fechaFin).getTime() - (Date.now() + desfase.current);
  const activa = subasta.estado === 'ACTIVA' && restante > 0;
  const voyGanando = subasta.ganadorId === usuario.id;
  const puedePujar = usuario.rol === 'POSTOR' && usuario.id !== subasta.vendedorId;

  return (
    <section className="sala">
      <button className="secundario" onClick={volver}>← Volver</button>
      <div className="sala-cuerpo">
        <div className="tarjeta">
          <span className={'chip ' + subasta.estado.toLowerCase()}>{ETIQUETA_ESTADO[subasta.estado]}</span>
          <h2>{subasta.titulo}</h2>
          {subasta.descripcion && <p>{subasta.descripcion}</p>}
          <p className="tenue">Vendedor: {subasta.vendedor} · Precio base {dinero(subasta.precioBase)} · Incremento {dinero(subasta.incrementoMinimo)}</p>

          <div className={'precio-vivo' + (destello ? ' destello' : '')}>
            <small>Precio actual</small>
            <strong>{dinero(subasta.precioActual)}</strong>
            <small>{subasta.ganador ? (voyGanando ? '¡Usted va ganando!' : `Va ganando: ${subasta.ganador}`) : 'Aún sin pujas'}</small>
          </div>

          <div className={'cuenta' + (activa && restante < 30000 ? ' urgente' : '')}>
            {activa ? <>Termina en <b>{tiempoRestante(restante)}</b></> : subasta.estado === 'ACTIVA' ? 'Cerrando…' : 'Subasta finalizada'}
          </div>

          {subasta.estado === 'ADJUDICADA' && <p className="aviso ok">Adjudicada a {subasta.ganador} por {dinero(subasta.precioActual)}</p>}
          {subasta.estado === 'DESIERTA' && <p className="aviso">La subasta cerró sin pujas.</p>}

          {activa && puedePujar && (
            <form className="form-puja" onSubmit={pujar}>
              <input type="number" step="0.01" min={subasta.montoMinimo} value={monto} onChange={(e) => setMonto(e.target.value)} required />
              <button type="submit" disabled={enviando || voyGanando}>{enviando ? 'Enviando…' : 'Pujar'}</button>
              <small className="tenue">Mínimo: {dinero(subasta.montoMinimo)}</small>
            </form>
          )}
          {aviso && <p className={'aviso ' + aviso.tipo}>{aviso.texto}</p>}
        </div>

        <aside className="tarjeta historial">
          <h3>Pujas recientes</h3>
          {pujas.length === 0 && <p className="tenue">Sin pujas todavía.</p>}
          <ol>
            {pujas.map((p) => (
              <li key={p.id}>
                <b>{dinero(p.monto)}</b> <span>{p.postor}</span>
                <small className="tenue">{new Date(p.fecha).toLocaleTimeString()}</small>
              </li>
            ))}
          </ol>
          <p className="tenue diminuto">Atendido por: {instancia || '—'} · versión {subasta.version}</p>
        </aside>
      </div>
    </section>
  );
}
