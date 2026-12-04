-- =====================================================================
-- Zentro · Facturación Federico
-- Paso 3: generación de facturas, usando las tablas y columnas que YA existen.
-- Solo agrega DOS columnas (en detalle_facturas) y la función que entrega el consecutivo.
-- No borra ni modifica datos. Se puede ejecutar varias veces.
-- Supabase > SQL Editor > New query > Run.
-- =====================================================================

-- ---------- 1) DETALLE: ejemplar y fecha de cada servicio ----------
-- Son los únicos datos que no caben en columnas existentes:
--   mascota_id     -> a qué ejemplar se le hizo el servicio (una factura puede tener varios)
--   fecha_servicio -> cuándo se realizó
-- mascotas.id es uuid, por eso la columna también.
alter table public.detalle_facturas
    add column if not exists mascota_id     uuid,
    add column if not exists fecha_servicio date;

-- La línea debe apuntar a un ejemplar que exista ("not valid": no revisa filas viejas)
alter table public.detalle_facturas drop constraint if exists detalle_facturas_mascota_id_fkey;
alter table public.detalle_facturas
    add constraint detalle_facturas_mascota_id_fkey
    foreign key (mascota_id) references public.mascotas (id)
    on delete restrict
    not valid;

-- ---------- 2) GENERAR FACTURA: consecutivo seguro ----------
-- Los borradores guardan un numero_factura provisional ('BORRADOR-xxxxxxxx') porque tu columna es obligatoria.
-- Al generar, esta función lo reemplaza por el número real.
-- configuracion_facturacion.consecutivo_actual = el PRÓXIMO número a entregar
-- (si vale 251 y el prefijo es FV, la próxima es FV-0251).
-- El UPDATE bloquea la fila de configuración mientras se ejecuta: dos facturas generadas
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
    if exists (select 1 from public.detalle_facturas where factura_id = p_factura_id and mascota_id is null) then
        raise exception 'Todos los servicios deben tener un ejemplar';
    end if;

    update public.configuracion_facturacion
    set consecutivo_actual = coalesce(consecutivo_actual, 1) + 1
    -- Supabase rechaza UPDATE sin WHERE. Solo hay una fila de configuración: se toma esa.
    where id = (select id from public.configuracion_facturacion order by id limit 1)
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
