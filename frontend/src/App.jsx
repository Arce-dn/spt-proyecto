import React, { useEffect, useState } from 'react';
import { api, conectarSocket, desconectarSocket, guardarSesion, usuarioGuardado } from './servicios.js';
import Acceso from './paginas/Acceso.jsx';
import Catalogo from './paginas/Catalogo.jsx';
import Sala from './paginas/Sala.jsx';
import NuevaSubasta from './paginas/NuevaSubasta.jsx';

export default function App() {
  const [usuario, setUsuario] = useState(usuarioGuardado());
  const [vista, setVista] = useState({ nombre: 'catalogo' });
  const [conectado, setConectado] = useState(false);
  const [notificaciones, setNotificaciones] = useState([]);
  const [verNotif, setVerNotif] = useState(false);

  // Conexión en tiempo real mientras haya sesión.
  useEffect(() => {
    if (!usuario) return;
    const s = conectarSocket();
    s.on('connect', () => setConectado(true));
    s.on('disconnect', () => setConectado(false));
    s.on('error_autenticacion', () => cerrarSesion());
    s.on('notificacion', (n) => setNotificaciones((prev) => [{ ...n, nueva: true }, ...prev].slice(0, 20)));
    api('/notificaciones').then(setNotificaciones).catch(() => {});
    return () => desconectarSocket();
  }, [usuario]);

  function iniciar(sesion) {
    guardarSesion(sesion);
    setUsuario(sesion.usuario);
  }

  function cerrarSesion() {
    guardarSesion(null);
    setUsuario(null);
    setNotificaciones([]);
    setVista({ nombre: 'catalogo' });
  }

  if (!usuario) return <Acceso onSesion={iniciar} />;

  const nuevas = notificaciones.filter((n) => n.nueva).length;

  return (
    <div className="app">
      <header className="barra">
        <button className="marca" onClick={() => setVista({ nombre: 'catalogo' })}>
          SPT <span>Subasta Pública en Tiempo Real</span>
        </button>
        <div className="barra-derecha">
          <span className={'estado-conexion ' + (conectado ? 'ok' : 'caido')} title="Conexión en tiempo real">
            {conectado ? '● En vivo' : '● Reconectando…'}
          </span>
          <div className="notif">
            <button
              onClick={() => {
                setVerNotif(!verNotif);
                setNotificaciones((p) => p.map((n) => ({ ...n, nueva: false })));
              }}
            >
              🔔 {nuevas > 0 && <b className="globo">{nuevas}</b>}
            </button>
            {verNotif && (
              <div className="panel-notif">
                {notificaciones.length === 0 && <p className="tenue">Sin notificaciones</p>}
                {notificaciones.map((n) => (
                  <p key={n.id} className={'n-' + n.tipo}>{n.mensaje}</p>
                ))}
              </div>
            )}
          </div>
          <span className="usuario">
            {usuario.nombre} <small>({usuario.rol.toLowerCase()})</small>
          </span>
          <button className="secundario" onClick={cerrarSesion}>Salir</button>
        </div>
      </header>

      <main>
        {vista.nombre === 'catalogo' && (
          <Catalogo usuario={usuario} abrir={(id) => setVista({ nombre: 'sala', id })} nueva={() => setVista({ nombre: 'nueva' })} />
        )}
        {vista.nombre === 'sala' && <Sala id={vista.id} usuario={usuario} volver={() => setVista({ nombre: 'catalogo' })} />}
        {vista.nombre === 'nueva' && (
          <NuevaSubasta creada={(s) => setVista({ nombre: 'sala', id: s.id })} cancelar={() => setVista({ nombre: 'catalogo' })} />
        )}
      </main>
    </div>
  );
}
