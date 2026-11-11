import React, { useEffect, useState } from 'react';
import { api, dinero, ETIQUETA_ESTADO, tiempoRestante } from '../servicios.js';

/** CU-02 Publicar y consultar subastas: catálogo. */
export default function Catalogo({ usuario, abrir, nueva }) {
  const [subastas, setSubastas] = useState([]);
  const [error, setError] = useState('');
  const [, setTic] = useState(0);

  useEffect(() => {
    let vivo = true;
    const cargar = () => api('/subastas').then((s) => vivo && setSubastas(s)).catch((e) => setError(e.message));
    cargar();
    const refresco = setInterval(cargar, 5000); // el catálogo no es crítico: basta con refrescar
    const reloj = setInterval(() => setTic((t) => t + 1), 1000);
    return () => {
      vivo = false;
      clearInterval(refresco);
      clearInterval(reloj);
    };
  }, []);

  return (
    <section>
      <div className="encabezado">
        <h2>Subastas</h2>
        {usuario.rol === 'VENDEDOR' && <button onClick={nueva}>+ Publicar subasta</button>}
      </div>
      {error && <p className="error">{error}</p>}
      <div className="rejilla">
        {subastas.map((s) => (
          <article key={s.id} className={'tarjeta subasta ' + s.estado.toLowerCase()} onClick={() => abrir(s.id)}>
            <span className={'chip ' + s.estado.toLowerCase()}>{ETIQUETA_ESTADO[s.estado]}</span>
            <h3>{s.titulo}</h3>
            <p className="precio">{dinero(s.precioActual)}</p>
            <p className="tenue">
              {s.estado === 'ACTIVA' && <>Termina en {tiempoRestante(new Date(s.fechaFin) - Date.now())}</>}
              {s.estado === 'PROGRAMADA' && <>Inicia {new Date(s.fechaInicio).toLocaleString()}</>}
              {s.estado === 'ADJUDICADA' && <>Ganador: {s.ganador}</>}
              {s.estado === 'DESIERTA' && <>Sin pujas</>}
            </p>
            <p className="tenue">Vendedor: {s.vendedor}</p>
          </article>
        ))}
        {subastas.length === 0 && <p className="tenue">No hay subastas publicadas.</p>}
      </div>
    </section>
  );
}
