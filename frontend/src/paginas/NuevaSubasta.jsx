import React, { useState } from 'react';
import { api } from '../servicios.js';

/** CU-02 (vendedor): publicar una subasta. */
export default function NuevaSubasta({ creada, cancelar }) {
  const [f, setF] = useState({ titulo: '', descripcion: '', precioBase: 100, incrementoMinimo: 10, duracionMinutos: 5 });
  const [error, setError] = useState('');
  const cambiar = (e) => setF({ ...f, [e.target.name]: e.target.value });

  async function enviar(e) {
    e.preventDefault();
    setError('');
    try {
      const s = await api('/subastas', {
        method: 'POST',
        body: {
          titulo: f.titulo,
          descripcion: f.descripcion || undefined,
          precioBase: Number(f.precioBase),
          incrementoMinimo: Number(f.incrementoMinimo),
          duracionMinutos: Number(f.duracionMinutos),
        },
      });
      creada(s);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <form className="tarjeta formulario" onSubmit={enviar}>
      <h2>Publicar subasta</h2>
      <label>Título<input name="titulo" value={f.titulo} onChange={cambiar} required minLength={3} maxLength={120} /></label>
      <label>Descripción<textarea name="descripcion" value={f.descripcion} onChange={cambiar} rows={3} /></label>
      <div className="fila">
        <label>Precio base (USD)<input name="precioBase" type="number" min="0.01" step="0.01" value={f.precioBase} onChange={cambiar} required /></label>
        <label>Incremento mínimo<input name="incrementoMinimo" type="number" min="0.01" step="0.01" value={f.incrementoMinimo} onChange={cambiar} required /></label>
        <label>Duración (min)<input name="duracionMinutos" type="number" min="1" max="10080" value={f.duracionMinutos} onChange={cambiar} required /></label>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="fila">
        <button type="submit">Publicar</button>
        <button type="button" className="secundario" onClick={cancelar}>Cancelar</button>
      </div>
    </form>
  );
}
