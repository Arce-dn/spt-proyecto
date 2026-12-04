import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ErrorApi, fechaHora, Notificacion, SubastaDetalle } from '../api';
import { useAviso } from '../componentes/comunes';
import { useSesion } from '../sesion';

export function Ingresar() {
  const { iniciar } = useSesion();
  const navegar = useNavigate();
  const [correo, setCorreo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setEnviando(true); setError('');
    try { await iniciar(correo, contrasena); navegar('/'); }
    catch (err) { setError((err as ErrorApi).message); }
    finally { setEnviando(false); }
  };

  return (
    <main className="contenedor estrecho">
      <form className="panel formulario" onSubmit={enviar}>
        <h1>Iniciar sesión</h1>
        <label>Correo electrónico<input type="email" required value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="email" /></label>
        <label>Contraseña<input type="password" required value={contrasena} onChange={(e) => setContrasena(e.target.value)} autoComplete="current-password" /></label>
        {error && <div className="resultado error">{error}</div>}
        <button className="boton boton-acento boton-ancho" disabled={enviando}>{enviando ? 'Ingresando…' : 'Ingresar'}</button>
        <p className="nota">¿No tiene cuenta? <Link to="/registro">Regístrese</Link></p>
        <details className="nota">
          <summary>Cuentas de demostración</summary>
          <p>Contraseña: <code>Spt2026!</code><br />vendedor@spt.local · postor1@spt.local · postor2@spt.local · postor3@spt.local · admin@spt.local</p>
        </details>
      </form>
    </main>
  );
}

export function Registro() {
  const { registrar } = useSesion();
  const navegar = useNavigate();
  const [d, setD] = useState({ nombre: '', correo: '', contrasena: '', rol: 'POSTOR' });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setEnviando(true); setError('');
    try { await registrar(d); navegar('/'); }
    catch (err) { setError((err as ErrorApi).message); }
    finally { setEnviando(false); }
  };

  return (
    <main className="contenedor estrecho">
      <form className="panel formulario" onSubmit={enviar}>
        <h1>Crear cuenta</h1>
        <label>Nombre completo<input required minLength={3} value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} /></label>
        <label>Correo electrónico<input type="email" required value={d.correo} onChange={(e) => setD({ ...d, correo: e.target.value })} /></label>
        <label>Contraseña (mínimo 8 caracteres)<input type="password" required minLength={8} value={d.contrasena} onChange={(e) => setD({ ...d, contrasena: e.target.value })} /></label>
        <fieldset className="opciones">
          <legend>Deseo participar como</legend>
          <label><input type="radio" name="rol" checked={d.rol === 'POSTOR'} onChange={() => setD({ ...d, rol: 'POSTOR' })} /> Postor (pujar por bienes)</label>
          <label><input type="radio" name="rol" checked={d.rol === 'VENDEDOR'} onChange={() => setD({ ...d, rol: 'VENDEDOR' })} /> Vendedor (publicar bienes y pujar en subastas ajenas)</label>
        </fieldset>
        {error && <div className="resultado error">{error}</div>}
        <button className="boton boton-acento boton-ancho" disabled={enviando}>{enviando ? 'Creando…' : 'Crear cuenta'}</button>
        <p className="nota">¿Ya tiene cuenta? <Link to="/ingresar">Inicie sesión</Link></p>
      </form>
    </main>
  );
}

export function Publicar() {
  const navegar = useNavigate();
  const avisar = useAviso();
  const [categorias, setCategorias] = useState<string[]>([]);
  const [d, setD] = useState({
    titulo: '', descripcion: '', categoria: 'General', imagenUrl: '', precioBase: '', incrementoMinimo: '5',
    inicio: 'ahora', fechaInicio: '', duracionMinutos: '60',
  });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { api<string[]>('/subastas/categorias').then(setCategorias).catch(() => {}); }, []);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setEnviando(true); setError('');
    try {
      const s = await api<SubastaDetalle>('/subastas', {
        metodo: 'POST',
        cuerpo: {
          titulo: d.titulo, descripcion: d.descripcion, categoria: d.categoria,
          imagenUrl: d.imagenUrl.trim() || undefined,
          precioBase: Number(d.precioBase), incrementoMinimo: Number(d.incrementoMinimo),
          duracionMinutos: Number(d.duracionMinutos),
          fechaInicio: d.inicio === 'programar' && d.fechaInicio ? new Date(d.fechaInicio).toISOString() : undefined,
        },
      });
      avisar('Subasta publicada.', 'ok');
      navegar(`/subastas/${s.id}`);
    } catch (err) { setError((err as ErrorApi).message); }
    finally { setEnviando(false); }
  };

  const campo = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) });

  return (
    <main className="contenedor estrecho">
      <form className="panel formulario" onSubmit={enviar}>
        <h1>Publicar un bien en subasta</h1>
        <label>Título<input required minLength={3} maxLength={150} {...campo('titulo')} /></label>
        <label>Descripción<textarea required minLength={10} rows={4} {...campo('descripcion')} /></label>
        <div className="dos-columnas">
          <label>Categoría<select {...campo('categoria')}>{categorias.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label>URL de imagen (opcional)<input type="url" placeholder="https://…" {...campo('imagenUrl')} /></label>
          <label>Precio base (USD)<input type="number" required min="0.01" step="0.01" {...campo('precioBase')} /></label>
          <label>Incremento mínimo (USD)<input type="number" required min="0.01" step="0.01" {...campo('incrementoMinimo')} /></label>
        </div>
        <fieldset className="opciones">
          <legend>Inicio</legend>
          <label><input type="radio" checked={d.inicio === 'ahora'} onChange={() => setD({ ...d, inicio: 'ahora' })} /> Iniciar inmediatamente</label>
          <label><input type="radio" checked={d.inicio === 'programar'} onChange={() => setD({ ...d, inicio: 'programar' })} /> Programar fecha y hora</label>
          {d.inicio === 'programar' && <input type="datetime-local" required {...campo('fechaInicio')} />}
        </fieldset>
        <label>Duración
          <select {...campo('duracionMinutos')}>
            <option value="2">2 minutos (demostración)</option>
            <option value="5">5 minutos</option>
            <option value="15">15 minutos</option>
            <option value="60">1 hora</option>
            <option value="360">6 horas</option>
            <option value="1440">1 día</option>
            <option value="4320">3 días</option>
            <option value="10080">7 días</option>
          </select>
        </label>
        {error && <div className="resultado error">{error}</div>}
        <button className="boton boton-acento boton-ancho" disabled={enviando}>{enviando ? 'Publicando…' : 'Publicar subasta'}</button>
      </form>
    </main>
  );
}

export function Notificaciones() {
  const { socket } = useSesion();
  const [lista, setLista] = useState<Notificacion[]>([]);
  useEffect(() => {
    api<Notificacion[]>('/notificaciones').then(setLista).catch(() => {});
    const alRecibir = (n: Notificacion) => setLista((l) => [{ ...n, leida: false }, ...l]);
    socket.on('notificacion', alRecibir);
    return () => { socket.off('notificacion', alRecibir); };
  }, [socket]);

  const marcarTodas = async () => {
    await api('/notificaciones/leidas', { metodo: 'PATCH' });
    setLista((l) => l.map((n) => ({ ...n, leida: true })));
    window.dispatchEvent(new Event('spt:notificaciones-leidas'));
  };

  return (
    <main className="contenedor estrecho">
      <div className="fila-entre"><h1 className="titulo-pagina">Notificaciones</h1>
        {lista.some((n) => !n.leida) && <button className="boton boton-chico" onClick={marcarTodas}>Marcar todas como leídas</button>}
      </div>
      {lista.length === 0 ? <p className="vacio">No tiene notificaciones.</p> : (
        <ul className="notificaciones">
          {lista.map((n) => (
            <li key={n.id} className={n.leida ? '' : 'no-leida'}>
              <div>{n.mensaje}</div>
              <small>{fechaHora(n.creadoEn)} {n.subastaId && <>· <Link to={`/subastas/${n.subastaId}`}>Ver subasta</Link></>}</small>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
