/**
 * Esquema de la base de datos (vista de información, VP3).
 * Se aplica al iniciar la aplicación con CREATE ... IF NOT EXISTS,
 * protegido por un bloqueo consultivo para que dos réplicas no choquen.
 */
export const ESQUEMA_SQL = `
CREATE TABLE IF NOT EXISTS usuarios (
  id            SERIAL PRIMARY KEY,
  nombre        VARCHAR(80)  NOT NULL,
  email         VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  rol           VARCHAR(10)  NOT NULL CHECK (rol IN ('POSTOR','VENDEDOR','ADMIN')),
  creado_en     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subastas (
  id                SERIAL PRIMARY KEY,
  vendedor_id       INT NOT NULL REFERENCES usuarios(id),
  titulo            VARCHAR(120) NOT NULL,
  descripcion       TEXT,
  precio_base       NUMERIC(12,2) NOT NULL CHECK (precio_base > 0),
  incremento_minimo NUMERIC(12,2) NOT NULL CHECK (incremento_minimo > 0),
  precio_actual     NUMERIC(12,2) NOT NULL,
  estado            VARCHAR(12) NOT NULL
                    CHECK (estado IN ('PROGRAMADA','ACTIVA','ADJUDICADA','DESIERTA','CANCELADA')),
  fecha_inicio      TIMESTAMPTZ NOT NULL,
  fecha_fin         TIMESTAMPTZ NOT NULL,
  fecha_cierre      TIMESTAMPTZ,
  ganador_id        INT REFERENCES usuarios(id),
  version           INT NOT NULL DEFAULT 0,
  creado_en         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (fecha_fin > fecha_inicio)
);
-- Índice usado por el Planificador de Cierre para localizar vencimientos.
CREATE INDEX IF NOT EXISTS ix_subastas_estado_fin ON subastas (estado, fecha_fin);

CREATE TABLE IF NOT EXISTS pujas (
  id         BIGSERIAL PRIMARY KEY,
  subasta_id INT NOT NULL REFERENCES subastas(id),
  postor_id  INT NOT NULL REFERENCES usuarios(id),
  monto      NUMERIC(12,2) NOT NULL,
  fecha      TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  estado     VARCHAR(10) NOT NULL CHECK (estado IN ('ACEPTADA','RECHAZADA')),
  motivo     VARCHAR(30)
);
CREATE INDEX IF NOT EXISTS ix_pujas_subasta ON pujas (subasta_id, id);

CREATE TABLE IF NOT EXISTS notificaciones (
  id         BIGSERIAL PRIMARY KEY,
  usuario_id INT NOT NULL REFERENCES usuarios(id),
  tipo       VARCHAR(20) NOT NULL,
  mensaje    VARCHAR(255) NOT NULL,
  datos      JSONB,
  leida      BOOLEAN NOT NULL DEFAULT false,
  fecha      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_notificaciones_usuario ON notificaciones (usuario_id, id DESC);
`;
