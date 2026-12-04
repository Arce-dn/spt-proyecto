import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Encabezado, ProveedorAvisos } from './componentes/comunes';
import Catalogo from './paginas/Catalogo';
import Detalle from './paginas/Detalle';
import { Ingresar, Notificaciones, Publicar, Registro } from './paginas/Formularios';
import { ProveedorSesion, useSesion } from './sesion';
import './estilos.css';

function Rutas() {
  const { usuario } = useSesion();
  const requiere = (ok: boolean, el: JSX.Element) => (ok ? el : <Navigate to="/ingresar" replace />);
  return (
    <>
      <Encabezado />
      <Routes>
        <Route path="/" element={<Catalogo />} />
        <Route path="/subastas/:id" element={<Detalle />} />
        <Route path="/ingresar" element={<Ingresar />} />
        <Route path="/registro" element={<Registro />} />
        <Route path="/publicar" element={requiere(usuario?.rol === 'VENDEDOR', <Publicar />)} />
        <Route path="/mis-subastas" element={requiere(usuario?.rol === 'VENDEDOR', <Catalogo soloMias />)} />
        <Route path="/notificaciones" element={requiere(!!usuario, <Notificaciones />)} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <footer className="pie">SPT · Proyecto 1 · Ingeniería de Software (IGF115) · Universidad de El Salvador · 2026</footer>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ProveedorSesion>
        <ProveedorAvisos>
          <Rutas />
        </ProveedorAvisos>
      </ProveedorSesion>
    </BrowserRouter>
  </StrictMode>,
);
