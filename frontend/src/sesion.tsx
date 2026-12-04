import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { api, guardarSesion, leerSesion, Usuario } from './api';

interface ContextoSesion {
  usuario: Usuario | null;
  token: string | null;
  socket: Socket;
  conectado: boolean;
  desfaseMs: number;
  iniciar: (correo: string, contrasena: string) => Promise<void>;
  registrar: (datos: { nombre: string; correo: string; contrasena: string; rol: string }) => Promise<void>;
  salir: () => void;
}

const Contexto = createContext<ContextoSesion>(null as unknown as ContextoSesion);

function crearSocket(token: string | null) {
  return io({ transports: ['websocket'], auth: token ? { token } : {}, reconnectionDelay: 500, reconnectionDelayMax: 3000 });
}

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const inicial = leerSesion();
  const [sesion, setSesion] = useState(inicial);
  const [socket, setSocket] = useState<Socket>(() => crearSocket(inicial?.token ?? null));
  const [conectado, setConectado] = useState(false);
  const [desfaseMs, setDesfase] = useState(0);

  // Sincroniza el reloj con el servidor: la hora oficial de la subasta es la del servidor.
  const sincronizarReloj = useCallback(async () => {
    try {
      const t0 = Date.now();
      const r = await api<{ horaServidor: string }>('/tiempo');
      const t1 = Date.now();
      setDesfase(new Date(r.horaServidor).getTime() - (t0 + t1) / 2);
    } catch { /* se reintenta en la próxima conexión */ }
  }, []);

  useEffect(() => {
    const on = () => { setConectado(true); sincronizarReloj(); };
    const off = () => setConectado(false);
    socket.on('connect', on);
    socket.on('disconnect', off);
    if (socket.connected) on();
    return () => { socket.off('connect', on); socket.off('disconnect', off); };
  }, [socket, sincronizarReloj]);

  const aplicar = useCallback((s: { token: string; usuario: Usuario } | null) => {
    guardarSesion(s);
    setSesion(s);
    setSocket((anterior) => { anterior.close(); return crearSocket(s?.token ?? null); });
  }, []);

  useEffect(() => {
    const expirada = () => aplicar(null);
    window.addEventListener('spt:sesion-expirada', expirada);
    return () => window.removeEventListener('spt:sesion-expirada', expirada);
  }, [aplicar]);

  const valor = useMemo<ContextoSesion>(() => ({
    usuario: sesion?.usuario ?? null,
    token: sesion?.token ?? null,
    socket,
    conectado,
    desfaseMs,
    iniciar: async (correo, contrasena) => {
      aplicar(await api('/auth/login', { metodo: 'POST', cuerpo: { correo, contrasena } }));
    },
    registrar: async (datos) => {
      aplicar(await api('/auth/registro', { metodo: 'POST', cuerpo: datos }));
    },
    salir: () => aplicar(null),
  }), [sesion, socket, conectado, desfaseMs, aplicar]);

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export const useSesion = () => useContext(Contexto);

/** Cuenta regresiva basada en la hora del servidor. */
export function useAhoraServidor(intervaloMs = 250) {
  const { desfaseMs } = useSesion();
  const [ahora, setAhora] = useState(Date.now() + desfaseMs);
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now() + desfaseMs), intervaloMs);
    return () => clearInterval(t);
  }, [desfaseMs, intervaloMs]);
  return ahora;
}

export function formatoRestante(ms: number) {
  if (ms <= 0) return '00:00';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const seg = s % 60;
  const dos = (n: number) => String(n).padStart(2, '0');
  if (d > 0) return `${d} d ${dos(h)} h ${dos(m)} min`;
  if (h > 0) return `${dos(h)}:${dos(m)}:${dos(seg)}`;
  return `${dos(m)}:${dos(seg)}`;
}
