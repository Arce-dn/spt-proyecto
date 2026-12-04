import { useCallback, useEffect, useState } from 'react';
import { api, SubastaResumen } from '../api';
import { TarjetaSubasta } from '../componentes/comunes';
import { useSesion } from '../sesion';

const FILTROS = [
  { valor: 'ACTIVA,PROGRAMADA', texto: 'Vigentes' },
  { valor: 'ACTIVA', texto: 'En curso' },
  { valor: 'PROGRAMADA', texto: 'Próximas' },
  { valor: 'ADJUDICADA,DESIERTA,CANCELADA', texto: 'Finalizadas' },
];

export default function Catalogo({ soloMias = false }: { soloMias?: boolean }) {
  const { socket, usuario } = useSesion();
  const [subastas, setSubastas] = useState<SubastaResumen[]>([]);
  const [estado, setEstado] = useState(soloMias ? '' : 'ACTIVA,PROGRAMADA');
  const [categoria, setCategoria] = useState('');
  const [q, setQ] = useState('');
  const [categorias, setCategorias] = useState<string[]>([]);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    const p = new URLSearchParams();
    if (estado) p.set('estado', estado);
    if (categoria) p.set('categoria', categoria);
    if (q.trim()) p.set('q', q.trim());
    if (soloMias && usuario) p.set('vendedorId', String(usuario.id));
    const r = await api<{ subastas: SubastaResumen[] }>(`/subastas?${p}`);
    setSubastas(r.subastas);
    setCargando(false);
  }, [estado, categoria, q, soloMias, usuario]);

  useEffect(() => { api<string[]>('/subastas/categorias').then(setCategorias).catch(() => {}); }, []);
  useEffect(() => { const t = setTimeout(cargar, 200); return () => clearTimeout(t); }, [cargar]);

  // Actualización en vivo del catálogo: precios y estados sin recargar la página.
  useEffect(() => {
    const alCambiar = (c: Partial<SubastaResumen> & { subastaId: number }) => {
      setSubastas((lista) => {
        const existe = lista.some((s) => s.id === c.subastaId);
        if (!existe || c.estado) { cargar(); return lista; }
        return lista.map((s) => (s.id === c.subastaId ? { ...s, ...c, id: s.id } : s));
      });
    };
    socket.on('catalogo_actualizado', alCambiar);
    socket.on('connect', cargar);
    return () => { socket.off('catalogo_actualizado', alCambiar); socket.off('connect', cargar); };
  }, [socket, cargar]);

  return (
    <main className="contenedor">
      {!soloMias && (
        <section className="portada">
          <h1>Subastas públicas en tiempo real</h1>
          <p>Puje por bienes publicados por vendedores verificados. Cada puja se refleja al instante para todos los participantes y la subasta se adjudica automáticamente al vencer su plazo.</p>
        </section>
      )}
      {soloMias && <h1 className="titulo-pagina">Mis subastas publicadas</h1>}

      <div className="filtros">
        {!soloMias && (
          <div className="pestanas">
            {FILTROS.map((f) => (
              <button key={f.valor} className={estado === f.valor ? 'activa' : ''} onClick={() => setEstado(f.valor)}>{f.texto}</button>
            ))}
          </div>
        )}
        <input className="buscar" placeholder="Buscar por título o descripción…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoría">
          <option value="">Todas las categorías</option>
          {categorias.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>

      {cargando ? <p className="vacio">Cargando subastas…</p> : subastas.length === 0 ? (
        <p className="vacio">No hay subastas que coincidan con los filtros.</p>
      ) : (
        <div className="rejilla">{subastas.map((s) => <TarjetaSubasta key={s.id} s={s} />)}</div>
      )}
    </main>
  );
}
