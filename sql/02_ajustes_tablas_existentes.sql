-- =====================================================================
-- Zentro · Facturación Federico
-- Ajustes ADITIVOS sobre las tablas que ya existen (clientes y mascotas).
-- Solo AGREGA columnas que faltan; no borra, no renombra ni cambia datos.
-- Se puede ejecutar varias veces sin problema ("if not exists").
-- Supabase > SQL Editor > New query > Run.
-- =====================================================================

-- CLIENTES: la ventana pide dirección y la tabla muestra "fecha de registro"
alter table public.clientes
    add column if not exists direccion  text,
    add column if not exists created_at timestamptz not null default now();
-- Los clientes que ya existían quedan con la fecha de hoy como registro.

-- MASCOTAS: datos que lleva la factura (especie, raza, sexo, microchip)
alter table public.mascotas
    add column if not exists especie   text,
    add column if not exists raza      text,
    add column if not exists sexo      text,
    add column if not exists microchip text;
