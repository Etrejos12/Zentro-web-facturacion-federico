-- =====================================================================
-- Zentro · Facturación Federico
-- Paso 1: tablas de clientes y mascotas + seguridad (RLS)
-- Se pega completo en Supabase > SQL Editor > New query > Run.
-- Se puede ejecutar varias veces sin daño (usa "if not exists" / "drop ... if exists").
-- =====================================================================

-- ---------- CLIENTES ----------
create table if not exists public.clientes (
    id          uuid primary key default gen_random_uuid(),            -- identificador único, lo crea la base
    user_id     uuid not null default auth.uid()                       -- dueño del registro = quien inició sesión
                references auth.users (id) on delete cascade,
    nombre      text not null,                                         -- único dato obligatorio
    documento   text,                                                  -- cédula / NIT (texto: puede llevar puntos o guion)
    telefono    text,
    correo      text,
    direccion   text,
    created_at  timestamptz not null default now()                     -- fecha de registro automática
);

-- No repetir documento dentro de los clientes de un mismo usuario (los vacíos sí pueden repetirse)
create unique index if not exists clientes_documento_unico
    on public.clientes (user_id, documento)
    where documento is not null;

-- ---------- MASCOTAS ----------
create table if not exists public.mascotas (
    id               uuid primary key default gen_random_uuid(),
    user_id          uuid not null default auth.uid()
                     references auth.users (id) on delete cascade,
    cliente_id       uuid not null
                     references public.clientes (id) on delete cascade, -- si se borra el cliente, se borran sus mascotas
    nombre           text not null,
    especie          text,
    raza             text,
    sexo             text check (sexo in ('Macho', 'Hembra')),
    fecha_nacimiento date,                                              -- la edad se calcula, no se guarda
    microchip        text,
    created_at       timestamptz not null default now()
);

create index if not exists mascotas_cliente_idx on public.mascotas (cliente_id);

-- ---------- SEGURIDAD (RLS) ----------
-- La llave "publishable" va visible en el navegador. Lo que protege los datos son estas reglas:
-- cada usuario solo ve y modifica filas donde user_id = su propio id.
alter table public.clientes enable row level security;
alter table public.mascotas enable row level security;

drop policy if exists "clientes: solo los propios" on public.clientes;
create policy "clientes: solo los propios"
    on public.clientes
    for all                                   -- select, insert, update y delete
    to authenticated                          -- solo usuarios con sesión iniciada
    using (user_id = auth.uid())              -- qué filas puede ver/modificar
    with check (user_id = auth.uid());        -- qué filas puede crear/dejar guardadas

drop policy if exists "mascotas: solo las propias" on public.mascotas;
create policy "mascotas: solo las propias"
    on public.mascotas
    for all
    to authenticated
    using (user_id = auth.uid())
    with check (
        user_id = auth.uid()
        -- además, el cliente al que se asocia debe ser suyo
        and exists (
            select 1 from public.clientes c
            where c.id = cliente_id and c.user_id = auth.uid()
        )
    );
