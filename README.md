# SPT · Subasta Pública en Tiempo Real

Prototipo funcional de la arquitectura del **Proyecto 1 de Ingeniería de Software (IGF115) — Universidad de El Salvador, ciclo II/2026**.
Plataforma web donde los vendedores publican bienes y los postores compiten con pujas que se reflejan en tiempo real para todos los participantes; las subastas se cierran y adjudican automáticamente al vencer su plazo.

## Ejecución rápida (Docker)

Requisitos: Docker Desktop 4.x (o Docker Engine 24+ con el complemento Compose v2) y conexión a Internet la primera vez.

```bash
docker compose up -d --build
```

Abra **http://localhost:8080**. La primera construcción tarda de 3 a 6 minutos.

| Cuenta | Rol | Contraseña |
|---|---|---|
| vendedor@spt.local | Vendedor | `Spt2026!` |
| postor1@spt.local, postor2@spt.local, postor3@spt.local | Postor | `Spt2026!` |
| admin@spt.local | Administrador | `Spt2026!` |

Comandos útiles:

```bash
docker compose ps                 # estado de los contenedores
docker compose logs -f app-1 app-2  # bitácora de las instancias (incluye el canal de correo simulado)
docker compose down               # detener (conserva los datos)
docker compose down -v            # detener y borrar la base de datos (vuelve a los datos de demostración)
```

## Arquitectura desplegada

```
Navegador ──HTTP/WS──► web (Nginx :8080) ──► app-1 (NestJS :3000) ─┐
                                        └──► app-2 (NestJS :3000) ─┼──► db (PostgreSQL 16)
                                                                    └──► redis (Redis 7, Pub/Sub)
```

- **backend/** — API REST y WebSocket (NestJS 11, TypeScript, TypeORM, Socket.IO con adaptador Redis).
  Monolito modular en capas: `dominio/` (reglas puras), `autenticacion/`, `subastas/` (gestión, motor de pujas y planificador de cierre), `notificaciones/` (canales como adaptadores), `tiempo-real/` (gateway).
- **frontend/** — SPA en React 18 + Vite, servida por Nginx, que además actúa como proxy inverso hacia las dos réplicas.
- **db/** — esquema SQL y datos de demostración (se cargan automáticamente al crear el volumen).
- **pruebas/** — verificación automatizada de los requisitos arquitectónicamente significativos (ASR-1 a ASR-5).

## Verificación de los requisitos significativos

```bash
cd pruebas
npm install
SPT_URLS=http://localhost:8080 npm run seguridad      # ASR-4
SPT_URLS=http://localhost:8080 npm run concurrencia   # ASR-2
SPT_URLS=http://localhost:8080 npm run latencia       # ASR-1
REINICIO_DETENER="docker compose stop app-1 app-2" REINICIO_INICIAR="docker compose start app-1 app-2" \
  SPT_URLS=http://localhost:8080 npm run cierre         # ASR-5
CAIDA_CMD="docker compose stop app-1" RECUPERAR_CMD="docker compose start app-1" \
  SPT_URLS=http://localhost:8080 node prueba-reconexion.mjs   # ASR-3
```

En Windows (PowerShell) defina las variables con `$env:SPT_URLS="http://localhost:8080"` antes de cada comando.
Los resultados de referencia están en `pruebas/resultados-verificacion.txt`.

## Ejecución sin Docker (desarrollo)

Requiere Node.js 22, PostgreSQL 16 y Redis 7 instalados localmente.

```bash
psql -U postgres -c "CREATE ROLE spt LOGIN PASSWORD 'spt'" -c "CREATE DATABASE spt OWNER spt"
psql -U spt -d spt -f db/01-esquema.sql -f db/02-datos-demo.sql
cd backend && npm install && npm run build
DATABASE_URL=postgres://spt:spt@localhost:5432/spt REDIS_URL=redis://localhost:6379 PUERTO=3000 npm start
cd ../frontend && npm install && npm run dev      # http://localhost:5173
```

El manual completo de instalación y uso se entrega como documento aparte (*Manual de instalación y ejecución*).
