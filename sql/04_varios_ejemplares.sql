-- =====================================================================
-- Zentro · Facturación Federico
-- Paso 4: varios ejemplares por factura (el ejemplar pasa a cada línea de servicio)
-- Ejecutar DESPUÉS de 03_facturacion.sql. Solo agrega; se puede ejecutar varias veces.
-- =====================================================================

-- La columna nueva debe tener el MISMO tipo que mascotas.id (uuid, bigint...).
-- Este bloque lo averigua solo y crea la columna con ese tipo.
do $$
declare
    v_tipo text;
begin
    select format_type(a.atttypid, a.atttypmod) into v_tipo
    from pg_attribute a
    where a.attrelid = 'public.mascotas'::regclass
      and a.attname = 'id'
      and not a.attisdropped;

    execute format('alter table public.detalle_facturas add column if not exists mascota_id %s', v_tipo);
end
$$;

-- Cada línea apunta a un ejemplar que exista ("not valid": no revisa las filas viejas)
alter table public.detalle_facturas drop constraint if exists detalle_facturas_mascota_id_fkey;
alter table public.detalle_facturas
    add constraint detalle_facturas_mascota_id_fkey
    foreign key (mascota_id) references public.mascotas (id)
    on delete restrict
    not valid;

-- Facturas antiguas de un solo ejemplar: sus líneas heredan el ejemplar de la cabecera
update public.detalle_facturas d
set mascota_id = f.mascota_id
from public.facturas f
where d.factura_id = f.id
  and d.mascota_id is null
  and f.mascota_id is not null;

-- Al generar, todas las líneas deben tener ejemplar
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
