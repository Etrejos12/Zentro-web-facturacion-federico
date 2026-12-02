-- =====================================================================
-- Zentro · Facturación Federico
-- Paso 3: generación de facturas (borradores, consecutivo seguro, datos del emisor)
-- Solo AGREGA o AJUSTA; no borra datos. Se puede ejecutar varias veces.
-- Supabase > SQL Editor > New query > Run.
-- =====================================================================

-- ---------- 1) FACTURAS ----------
-- Un borrador todavía no tiene número: se asigna al generarla.
-- (UNIQUE permite varios NULL, así que varios borradores no chocan.)
alter table public.facturas
    alter column numero_factura drop not null;

alter table public.facturas
    add column if not exists forma_pago  text,
    add column if not exists created_at  timestamptz not null default now(),  -- cuándo se creó el borrador
    add column if not exists generada_at timestamptz;                         -- cuándo se generó

-- Estados permitidos. "not valid" = solo se exige a las filas nuevas o modificadas.
alter table public.facturas drop constraint if exists facturas_estado_chk;
alter table public.facturas
    add constraint facturas_estado_chk
    check (estado in ('borrador', 'pendiente', 'pagada')) not valid;

-- El ejemplar de la factura debe existir en mascotas
alter table public.facturas drop constraint if exists facturas_mascota_id_fkey;
alter table public.facturas
    add constraint facturas_mascota_id_fkey
    foreign key (mascota_id) references public.mascotas (id)
    on delete restrict
    not valid;

-- ---------- 2) DETALLE: fecha en que se realizó cada servicio ----------
alter table public.detalle_facturas
    add column if not exists fecha_servicio date;

-- ---------- 3) DATOS DEL EMISOR (veterinario) y datos de pago ----------
alter table public.configuracion_facturacion
    add column if not exists tarjeta_profesional text,
    add column if not exists banco               text,
    add column if not exists tipo_cuenta         text,
    add column if not exists numero_cuenta       text,
    add column if not exists titular_cuenta      text;

-- Seguridad: misma regla que el resto de tablas (solo usuarios con sesión)
alter table public.configuracion_facturacion enable row level security;

drop policy if exists "Acceso autenticado" on public.configuracion_facturacion;
create policy "Acceso autenticado"
    on public.configuracion_facturacion
    for all
    to authenticated
    using (true)
    with check (true);

-- Que solo exista UNA fila de configuración
create unique index if not exists configuracion_una_sola_fila
    on public.configuracion_facturacion ((true));

-- ---------- 4) GENERAR FACTURA: consecutivo seguro ----------
-- consecutivo_actual = el PRÓXIMO número a entregar (si vale 251 y el prefijo es FV, la próxima es FV-0251).
-- El UPDATE bloquea la fila de configuración mientras se ejecuta, así que dos facturas generadas
-- casi a la vez nunca reciben el mismo número.
create or replace function public.generar_factura(p_factura_id uuid)
returns text
language plpgsql
as $$
declare
    v_estado  text;
    v_prefijo text;
    v_numero  integer;
    v_codigo  text;
begin
    select estado into v_estado
    from public.facturas
    where id = p_factura_id
    for update;                                   -- bloquea esta factura mientras se genera

    if not found then
        raise exception 'La factura no existe';
    end if;
    if v_estado is distinct from 'borrador' then
        raise exception 'La factura ya fue generada';
    end if;
    if not exists (select 1 from public.detalle_facturas where factura_id = p_factura_id) then
        raise exception 'La factura no tiene servicios';
    end if;

    update public.configuracion_facturacion
    set consecutivo_actual = coalesce(consecutivo_actual, 1) + 1
    returning coalesce(prefijo, 'FV'), consecutivo_actual - 1
    into v_prefijo, v_numero;

    if v_numero is null then
        raise exception 'Falta la configuración de facturación';
    end if;

    v_codigo := v_prefijo || '-' || lpad(v_numero::text, 4, '0');   -- FV-0251

    update public.facturas f
    set numero_factura = v_codigo,
        estado         = 'pendiente',
        fecha_emision  = (now() at time zone 'America/Bogota')::date,   -- fecha de Colombia, no del servidor
        generada_at    = now(),
        subtotal       = s.suma,
        total          = s.suma - coalesce(f.descuento, 0)
    from (
        select coalesce(sum(total), 0) as suma
        from public.detalle_facturas
        where factura_id = p_factura_id
    ) s
    where f.id = p_factura_id;

    return v_codigo;
end;
$$;
