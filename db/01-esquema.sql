-- =====================================================================
-- SPT - Subasta Pública en Tiempo Real
-- Esquema de base de datos (PostgreSQL 16)
-- =====================================================================

CREATE TABLE IF NOT EXISTS usuarios (
  id               SERIAL PRIMARY KEY,
  nombre           VARCHAR(120) NOT NULL,
  correo           VARCHAR(160) NOT NULL,
  hash_contrasena  VARCHAR(100) NOT NULL,
  rol              VARCHAR(20)  NOT NULL CHECK (rol IN ('POSTOR','VENDEDOR','ADMIN')),
  creado_en        TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_usuarios_correo ON usuarios (correo);

CREATE TABLE IF NOT EXISTS subastas (
  id                      SERIAL PRIMARY KEY,
  vendedor_id             INT           NOT NULL REFERENCES usuarios(id),
  titulo                  VARCHAR(150)  NOT NULL,
  descripcion             TEXT          NOT NULL,
  imagen_url              VARCHAR(500),
  categoria               VARCHAR(60)   NOT NULL DEFAULT 'General',
  precio_base             NUMERIC(12,2) NOT NULL CHECK (precio_base > 0),
  incremento_minimo       NUMERIC(12,2) NOT NULL CHECK (incremento_minimo > 0),
  precio_actual           NUMERIC(12,2) NOT NULL,
  ganador_provisional_id  INT REFERENCES usuarios(id),
  total_pujas             INT           NOT NULL DEFAULT 0,
  fecha_inicio            TIMESTAMPTZ   NOT NULL,
  fecha_fin               TIMESTAMPTZ   NOT NULL,
  estado                  VARCHAR(20)   NOT NULL
                          CHECK (estado IN ('PROGRAMADA','ACTIVA','CERRADA','ADJUDICADA','DESIERTA','CANCELADA')),
  version                 INT           NOT NULL DEFAULT 0,
  creado_en               TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT ck_subastas_fechas CHECK (fecha_fin > fecha_inicio),
  CONSTRAINT ck_subastas_vendedor_no_gana CHECK (ganador_provisional_id IS NULL OR ganador_provisional_id <> vendedor_id)
);
-- Índice usado por el planificador para localizar vencimientos.
CREATE INDEX IF NOT EXISTS ix_subastas_estado_fin ON subastas (estado, fecha_fin);

CREATE TABLE IF NOT EXISTS pujas (
  id              SERIAL PRIMARY KEY,
  subasta_id      INT           NOT NULL REFERENCES subastas(id),
  postor_id       INT           NOT NULL REFERENCES usuarios(id),
  monto           NUMERIC(12,2) NOT NULL CHECK (monto > 0),
  estado          VARCHAR(12)   NOT NULL CHECK (estado IN ('ACEPTADA','RECHAZADA')),
  motivo_rechazo  VARCHAR(40),
  creado_en       TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_pujas_subasta ON pujas (subasta_id, creado_en);

-- Las pujas son inmutables (registro auditable): se impide modificarlas o borrarlas.
CREATE OR REPLACE FUNCTION fn_pujas_inmutables() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Las pujas son inmutables';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS tg_pujas_inmutables ON pujas;
CREATE TRIGGER tg_pujas_inmutables BEFORE UPDATE OR DELETE ON pujas
  FOR EACH ROW EXECUTE FUNCTION fn_pujas_inmutables();

CREATE TABLE IF NOT EXISTS adjudicaciones (
  id           SERIAL PRIMARY KEY,
  subasta_id   INT           NOT NULL REFERENCES subastas(id),
  ganador_id   INT           NOT NULL REFERENCES usuarios(id),
  monto_final  NUMERIC(12,2) NOT NULL,
  fecha        TIMESTAMPTZ   NOT NULL DEFAULT now()
);
-- Garantiza que cada subasta se adjudique exactamente una vez.
CREATE UNIQUE INDEX IF NOT EXISTS ux_adjudicaciones_subasta ON adjudicaciones (subasta_id);

CREATE TABLE IF NOT EXISTS notificaciones (
  id          SERIAL PRIMARY KEY,
  usuario_id  INT          NOT NULL REFERENCES usuarios(id),
  tipo        VARCHAR(30)  NOT NULL,
  mensaje     VARCHAR(300) NOT NULL,
  subasta_id  INT REFERENCES subastas(id),
  leida       BOOLEAN      NOT NULL DEFAULT false,
  creado_en   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_notificaciones_usuario ON notificaciones (usuario_id, leida);
