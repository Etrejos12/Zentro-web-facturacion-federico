-- =====================================================================
-- Zentro · Facturación Federico
-- Paso 4: eliminar un cliente junto con TODO lo que depende de él.
-- Ejecutar DESPUÉS de 03_facturacion.sql. Se puede ejecutar varias veces.
-- Supabase > SQL Editor > New query > Run.
-- =====================================================================
--
-- Borra, en este orden (de lo más "hijo" a lo más "padre", para no chocar con las llaves foráneas):
--   1) las líneas (detalle_facturas) de las facturas del cliente
--   2) las facturas del cliente
--   3) los ejemplares (mascotas) del cliente
--   4) el cliente
--
-- Todo ocurre dentro de UNA sola función: o se borra todo o no se borra nada
-- (si algo falla a la mitad, la base vuelve a como estaba). Hacerlo desde la página, paso a paso,
-- podría dejar un cliente a medio borrar si se cae la conexión.
--
-- Se compara con ::text para que funcione sin importar si documento es texto o número en tus tablas.
-- Cada DELETE lleva su WHERE (Supabase rechaza DELETE/UPDATE sin él).
create or replace function public.eliminar_cliente(p_documento text)
returns void
language plpgsql
as $$
begin
    if not exists (select 1 from public.clientes where documento::text = p_documento) then
        raise exception 'El cliente no existe';
    end if;

    -- Líneas de las facturas del cliente y líneas que apunten a sus ejemplares
    delete from public.detalle_facturas
    where factura_id in (select id from public.facturas where documento_cliente::text = p_documento)
       or mascota_id in (select id from public.mascotas where documento_cliente::text = p_documento);

    delete from public.facturas  where documento_cliente::text = p_documento;
    delete from public.mascotas  where documento_cliente::text = p_documento;
    delete from public.clientes  where documento::text = p_documento;
end;
$$;
