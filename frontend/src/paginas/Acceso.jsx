import React, { useState } from 'react';
import { api } from '../servicios.js';

/** CU-01 Autenticarse: inicio de sesión y registro. */
export default function Acceso({ onSesion }) {
  const [modo, setModo] = useState('login');
  const [f, setF] = useState({ nombre: '', email: '', password: '', rol: 'POSTOR' });
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const cambiar = (e) => setF({ ...f, [e.target.name]: e.target.value });

  async function enviar(e) {
    e.preventDefault();
    setError('');
    setCargando(true);
    try {
      const sesion =
        modo === 'login'
          ? await api('/auth/login', { method: 'POST', body: { email: f.email, password: f.password } })
          : await api('/auth/registro', { method: 'POST', body: f });
      onSesion(sesion);
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="acceso">
      <form className="tarjeta" onSubmit={enviar}>
        <h1>SPT</h1>
        <p className="tenue">Subasta Pública en Tiempo Real</p>
        <div className="pestanas">
          <button type="button" className={modo === 'login' ? 'activa' : ''} onClick={() => setModo('login')}>Iniciar sesión</button>
          <button type="button" className={modo === 'registro' ? 'activa' : ''} onClick={() => setModo('registro')}>Registrarse</button>
        </div>
        {modo === 'registro' && (
          <>
            <label>Nombre<input name="nombre" value={f.nombre} onChange={cambiar} required minLength={2} /></label>
            <label>Rol
              <select name="rol" value={f.rol} onChange={cambiar}>
                <option value="POSTOR">Postor</option>
                <option value="VENDEDOR">Vendedor</option>
              </select>
            </label>
          </>
        )}
        <label>Correo<input name="email" type="email" value={f.email} onChange={cambiar} required /></label>
        <label>Contraseña<input name="password" type="password" value={f.password} onChange={cambiar} required minLength={6} /></label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={cargando}>{cargando ? 'Procesando…' : modo === 'login' ? 'Entrar' : 'Crear cuenta'}</button>
        <p className="ayuda">
          Usuarios de demostración (contraseña <code>spt12345</code>):<br />
          vendedor@spt.test · postor1@spt.test · postor2@spt.test · postor3@spt.test
        </p>
      </form>
    </div>
  );
}
