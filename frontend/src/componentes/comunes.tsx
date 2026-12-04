import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { api, dinero, Estado, ETIQUETA_ESTADO, Notificacion, SubastaResumen } from '../api';
import { formatoRestante, useAhoraServidor, useSesion } from '../sesion';

// ---------- Avisos emergentes ----------
type Aviso = { id: number; texto: string; tipo: 'ok' | 'error' | 'info' };
const ContextoAvisos = createContext<(texto: string, tipo?: Aviso['tipo']) => void>(() => {});
export const useAviso = () => useContext(ContextoAvisos);

export function ProveedorAvisos({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const avisar = useCallback((texto: string, tipo: Aviso['tipo'] = 'info') => {
    const id = Date.now() + Math.random();
    setAvisos((a) => [...a, { id, texto, tipo }]);
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), 4500);
  }, []);
  return (
    <ContextoAvisos.Provider value={avisar}>
      {children}
      <div className="avisos" role="status" aria-live="polite">
        {avisos.map((a) => <div key={a.id} className={`aviso aviso-${a.tipo}`}>{a.texto}</div>)}
      </div>
    </ContextoAvisos.Provider>
  );
}

// ---------- Insignias ----------
export function EstadoBadge({ estado }: { estado: Estado }) {
  return <span className={`badge badge-${estado.toLowerCase()}`}>{ETIQUETA_ESTADO[estado]}</span>;
}

const ICONO_CATEGORIA: Record<string, string> = {
  Electrónica: '💻', Vehículos: '🚲', Hogar: '🛋️', Arte: '🖼️', Coleccionables: '🪙', Inmuebles: '🏠', Otros: '📦', General: '🔨',
};

export function Imagen({ s, grande = false }: { s: Pick<SubastaResumen, 'imagenUrl' | 'categoria' | 'titulo'>; grande?: boolean }) {
  const [fallo, setFallo] = useState(false);
  if (s.imagenUrl && !fallo) {
    return <img className={grande ? 'imagen imagen-grande' : 'imagen'} src={s.imagenUrl} alt={s.titulo} onError={() => setFallo(true)} />;
  }
  return (
    <div className={`${grande ? 'imagen imagen-grande' : 'imagen'} imagen-vacia`} aria-hidden>
      <span>{ICONO_CATEGORIA[s.categoria] ?? '🔨'}</span>
    </div>
  );
}

export function TiempoRestante({ fechaFin, fechaInicio, estado }: { fechaFin: string; fechaInicio: string; estado: Estado }) {
  const ahora = useAhoraServidor();
  if (estado === 'PROGRAMADA') return <span className="restante">Inicia en {formatoRestante(new Date(fechaInicio).getTime() - ahora)}</span>;
  if (estado !== 'ACTIVA') return <span className="restante">Finalizada</span>;
  const ms = new Date(fechaFin).getTime() - ahora;
  return <span className={`restante ${ms < 60_000 ? 'urgente' : ''}`}>⏱ {formatoRestante(ms)}</span>;
}

export function TarjetaSubasta({ s }: { s: SubastaResumen }) {
  return (
    <Link to={`/subastas/${s.id}`} className="tarjeta">
      <Imagen s={s} />
      <div className="tarjeta-cuerpo">
        <div className="fila-entre">
          <span className="categoria">{s.categoria}</span>
          <EstadoBadge estado={s.estado} />
        </div>
        <h3>{s.titulo}</h3>
        <div className="fila-entre tarjeta-pie">
          <div>
            <div className="etiqueta">{s.totalPujas ? 'Puja actual' : 'Precio base'}</div>
            <div className="precio">{dinero(s.precioActual)}</div>
          </div>
          <div className="derecha">
            <div className="etiqueta">{s.totalPujas} {s.totalPujas === 1 ? 'puja' : 'pujas'}</div>
            <TiempoRestante fechaFin={s.fechaFin} fechaInicio={s.fechaInicio} estado={s.estado} />
          </div>
        </div>
      </div>
    </Link>
  );
}

// ---------- Encabezado con notificaciones en vivo ----------
export function Encabezado() {
  const { usuario, salir, socket, conectado } = useSesion();
  const [noLeidas, setNoLeidas] = useState(0);
  const avisar = useAviso();
  const navegar = useNavigate();

  useEffect(() => {
    if (!usuario) { setNoLeidas(0); return; }
    api<Notificacion[]>('/notificaciones').then((l) => setNoLeidas(l.filter((n) => !n.leida).length)).catch(() => {});
    const alRecibir = (n: Notificacion) => {
      setNoLeidas((x) => x + 1);
      avisar(n.mensaje, n.tipo === 'PUJA_SUPERADA' ? 'error' : 'ok');
    };
    const alLeer = () => setNoLeidas(0);
    socket.on('notificacion', alRecibir);
    window.addEventListener('spt:notificaciones-leidas', alLeer);
    return () => { socket.off('notificacion', alRecibir); window.removeEventListener('spt:notificaciones-leidas', alLeer); };
  }, [usuario, socket, avisar]);

  return (
    <header className="encabezado">
      <div className="contenedor encabezado-fila">
        <Link to="/" className="marca"><span className="marca-icono">🔨</span> SPT <small>Subasta Pública en Tiempo Real</small></Link>
        <nav className="menu">
          <NavLink to="/" end>Subastas</NavLink>
          {usuario?.rol === 'VENDEDOR' && <NavLink to="/mis-subastas">Mis subastas</NavLink>}
          {usuario?.rol === 'VENDEDOR' && <NavLink to="/publicar" className="boton boton-acento boton-chico">+ Publicar</NavLink>}
          {usuario && (
            <NavLink to="/notificaciones" className="campana" aria-label="Notificaciones">
              🔔{noLeidas > 0 && <span className="contador">{noLeidas}</span>}
            </NavLink>
          )}
          <span className={`punto ${conectado ? 'punto-ok' : 'punto-error'}`} title={conectado ? 'Conectado en tiempo real' : 'Reconectando…'} />
          {usuario ? (
            <span className="usuario">
              {usuario.nombre} <small>({usuario.rol.toLowerCase()})</small>
              <button className="enlace" onClick={() => { salir(); navegar('/'); }}>Salir</button>
            </span>
          ) : (
            <>
              <NavLink to="/ingresar">Ingresar</NavLink>
              <NavLink to="/registro" className="boton boton-chico">Crear cuenta</NavLink>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
