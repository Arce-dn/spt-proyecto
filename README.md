# SPT · Subasta Pública en Tiempo Real — Prototipo arquitectónico

Universidad de El Salvador · FIA · EISI · Ingeniería de Software (IGF115) · Ciclo II/2026
Proyecto 1 · Etapa I · **Hito 1 – LCA (fin de Elaboración, RUP)**

Este repositorio contiene el **esqueleto ejecutable** de la arquitectura descrita en el
*Documento de arquitectura v1 (ISO/IEC/IEEE 42010)*. Su objetivo es demostrar el
**flujo crítico de la puja en tiempo real de extremo a extremo** y el **control de
concurrencia**, que son los mayores riesgos técnicos del producto (R1 y R3).

## 1. Arquitectura en una imagen

```
Navegador (React + Socket.IO)
        │ HTTP /api  ·  WebSocket /socket.io
        ▼
   Nginx (web:8080) ── reparte entre ──►  app-1  |  app-2   (NestJS, sin estado)
                                             │        │
                                   PostgreSQL (fuente de verdad, bloqueo por subasta)
                                   Redis Pub/Sub (difusión entre réplicas)
```

| Decisión | Dónde se ve en el código |
|---|---|
| D1 Monolito modular en capas | `backend/src/app.module.ts` (un módulo por componente) |
| D2 WebSocket (Socket.IO) | `backend/src/tiempo-real/subastas.gateway.ts`, `frontend/src/paginas/Sala.jsx` |
| D3 PostgreSQL + bloqueo de fila | `backend/src/pujas/motor-pujas.service.ts` (`SELECT … FOR UPDATE`) |
| D4 Redis Pub/Sub entre instancias | `backend/src/infraestructura/redis-io.adapter.ts` |
| D5 Planificador por consulta | `backend/src/cierre/planificador-cierre.service.ts` (`FOR UPDATE SKIP LOCKED`) |
| D6 JWT de vida corta | `backend/src/auth/` (REST y handshake WebSocket) |
| D7 Docker Compose | `docker-compose.yml` |
| D8 SPA React | `frontend/` |

## 2. Requisitos

* Docker y Docker Compose v2 (recomendado), **o**
* Node.js 22, PostgreSQL 16 y (opcional) Redis 7 para ejecución local.

## 3. Puesta en marcha (un solo comando — ASR-7)

```bash
docker compose up --build
```

Abrir <http://localhost:8080>. Usuarios de demostración (contraseña `spt12345`):

| Correo | Rol |
|---|---|
| vendedor@spt.test | Vendedor |
| postor1@spt.test, postor2@spt.test, postor3@spt.test | Postor |

Al primer arranque se crea una subasta de demostración de 30 minutos.

### Ejecución local sin Docker

```bash
# Backend (requiere PostgreSQL con usuario/contraseña/base "spt")
cd backend && npm install && npm run dev        # http://localhost:3000/api
# Frontend
cd frontend && npm install && npm run dev       # http://localhost:5173
```

Variables: `DATABASE_URL`, `REDIS_URL` (opcional; sin ella se usa una sola instancia),
`JWT_SECRET`, `INSTANCIA`, `PORT`.

## 4. Guion de demostración del Hito 1

1. **Puja de extremo a extremo.** Abrir dos navegadores (uno en ventana privada) con
   `postor1` y `postor2`, entrar a la misma subasta y pujar. El precio cambia en ambos
   al instante y el postor superado recibe una notificación 🔔.
2. **Difusión entre réplicas.** En la sala se muestra qué réplica atiende a cada
   navegador (“Atendido por: app-1/app-2”). Aunque estén en réplicas distintas, ambos
   reciben las pujas (Redis Pub/Sub).
3. **Control de concurrencia (ASR-2).** `cd pruebas && npm install && npm run concurrencia`
4. **Recuperación (ASR-3).** Con la sala abierta: `docker compose stop app-1`. El cliente
   se reconecta a `app-2` y recupera precio, ganador y tiempo restante desde la BD.
   Después: `docker compose start app-1`.
5. **Cierre fiable (ASR-5).** Publicar una subasta de 1 minuto como vendedor, pujar y
   esperar: se adjudica una sola vez y llegan las notificaciones de ganador y de cierre.
   Puede reiniciarse `docker compose restart app-1 app-2` cerca del vencimiento.
6. **Seguridad y latencia.** `npm run seguridad` y `npm run latencia`.

## 5. Pruebas

| Comando | Qué verifica |
|---|---|
| `cd backend && npm test` | Reglas del dominio (invariantes de la puja y máquina de estados) |
| `cd pruebas && npm run concurrencia` | ASR-2: 20 pujas simultáneas, orden total, cero pérdidas |
| `cd pruebas && npm run latencia` | ASR-1: p95 de entrega a 20 espectadores ≤ 1 s |
| `cd pruebas && npm run seguridad` | ASR-4: 401 / 403 / validación / socket sin token |

Los scripts de `pruebas/` usan `SPT_URL` (por defecto `http://localhost:8080`).

## 6. Estructura

```
backend/src
  dominio/            reglas-subasta.ts (invariantes, máquina de estados) + pruebas
  infraestructura/    PostgreSQL, esquema, adaptador Redis, eventos de dominio
  auth/               registro, login, JWT, guardas de rol, datos de demostración
  subastas/           publicar, consultar, cancelar (repositorio + servicio + REST)
  pujas/              MOTOR DE PUJAS (exclusión mutua por subasta)
  tiempo-real/        Gateway WebSocket (salas por subasta y por usuario)
  cierre/             Planificador de cierre y adjudicación
  notificaciones/     servicio + canales (aplicación y correo simulado)
frontend/src          SPA React: acceso, catálogo, publicar, sala en vivo
pruebas/              scripts de verificación de los ASR
docs/                 documentos de la Etapa I
```

## 7. API resumida

REST (prefijo `/api`): `POST auth/registro`, `POST auth/login`, `GET subastas`,
`GET subastas/:id`, `POST subastas` (vendedor), `POST subastas/:id/cancelar` (vendedor),
`POST subastas/:id/pujas` (postor; alternativa REST), `GET subastas/:id/pujas`
(historial de auditoría), `GET notificaciones`, `GET salud`.

WebSocket — cliente → servidor: `unirse`, `salir`, `pujar` (con acuse).
Servidor → cliente: `puja:aceptada`, `subasta:cerrada`, `subasta:estado`, `notificacion`.

## 8. Limitaciones conocidas del prototipo

* Sin TLS: Nginx expone HTTP en el puerto 8080 (en producción, 443 con certificado).
* El canal de correo está simulado (escribe en el log).
* Una subasta muy disputada serializa sus pujas en una sola fila (límite aceptado, ver
  Documento de arquitectura §8.4).
