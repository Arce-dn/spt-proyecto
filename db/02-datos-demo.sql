-- =====================================================================
-- Datos de demostración. Contraseña de todos los usuarios: Spt2026!
-- Las fechas son relativas al momento de creación de la base de datos.
-- =====================================================================

INSERT INTO usuarios (nombre, correo, hash_contrasena, rol) VALUES
 ('Administrador SPT', 'admin@spt.local',    '$2a$10$eRu/oPNlFAwqUwK.aPiB9ewGEtC034h/16MKNcLEWGMRQpIaAfc4u', 'ADMIN'),
 ('Ana Martínez',      'vendedor@spt.local', '$2a$10$eRu/oPNlFAwqUwK.aPiB9ewGEtC034h/16MKNcLEWGMRQpIaAfc4u', 'VENDEDOR'),
 ('Carlos Rivas',      'postor1@spt.local',  '$2a$10$eRu/oPNlFAwqUwK.aPiB9ewGEtC034h/16MKNcLEWGMRQpIaAfc4u', 'POSTOR'),
 ('Daniela López',     'postor2@spt.local',  '$2a$10$eRu/oPNlFAwqUwK.aPiB9ewGEtC034h/16MKNcLEWGMRQpIaAfc4u', 'POSTOR'),
 ('Eduardo Pérez',     'postor3@spt.local',  '$2a$10$eRu/oPNlFAwqUwK.aPiB9ewGEtC034h/16MKNcLEWGMRQpIaAfc4u', 'POSTOR')
ON CONFLICT DO NOTHING;

INSERT INTO subastas (vendedor_id, titulo, descripcion, categoria, precio_base, incremento_minimo, precio_actual,
                      fecha_inicio, fecha_fin, estado)
SELECT v.id, x.titulo, x.descripcion, x.categoria, x.base, x.inc, x.base,
       now() + x.ini, now() + x.fin, x.estado
FROM usuarios v,
(VALUES
 ('Laptop Lenovo ThinkPad T14 (2024)', 'Laptop de 14 pulgadas, Intel Core i7, 16 GB de RAM y SSD de 512 GB. Incluye cargador original. Excelente estado.', 'Electrónica', 450.00, 10.00, interval '0 minutes', interval '3 hours', 'ACTIVA'),
 ('Bicicleta de montaña Trek Marlin 5', 'Bicicleta rodado 29, talla M, frenos de disco hidráulicos y suspensión delantera. Poco uso.', 'Vehículos', 300.00, 5.00, interval '0 minutes', interval '90 minutes', 'ACTIVA'),
 ('Pintura al óleo "Lago de Coatepeque"', 'Obra original de artista salvadoreño, 60 × 80 cm, con marco de madera. Certificado de autenticidad.', 'Arte', 120.00, 5.00, interval '0 minutes', interval '6 minutes', 'ACTIVA'),
 ('Juego de comedor de caoba (6 sillas)', 'Mesa rectangular de caoba sólida con seis sillas tapizadas. Ideal para hogar o restaurante.', 'Hogar', 600.00, 20.00, interval '0 minutes', interval '1 day', 'ACTIVA'),
 ('Colección de monedas conmemorativas', 'Lote de 25 monedas conmemorativas de Centroamérica en estuche protector.', 'Coleccionables', 80.00, 2.50, interval '15 minutes', interval '2 hours', 'PROGRAMADA')
) AS x(titulo, descripcion, categoria, base, inc, ini, fin, estado)
WHERE v.correo = 'vendedor@spt.local'
  AND NOT EXISTS (SELECT 1 FROM subastas);
