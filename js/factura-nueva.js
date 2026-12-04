// Pestaña "Nueva factura": se arma un borrador (cliente y, por cada servicio, el ejemplar y la fecha) y se guarda
// cuantas veces haga falta. Al "Generar", la base le asigna el número consecutivo.
import { supabase } from './supabase.js'
import { escapar, pesos, formatoFecha, hoyISO } from './utilidades.js'
import { confirmar } from './confirmar.js'

export function iniciarNueva({ alCambiar, alGenerar }) {
    const $ = (id) => document.getElementById(id)

    const selCliente = $('facturaCliente')
    const selEjemplar = $('lineaEjemplar')   // el ejemplar se elige en cada línea, no en la factura
    const selServicio = $('lineaServicio')
    const inFecha = $('lineaFecha')
    const inCantidad = $('lineaCantidad')
    const inPrecio = $('lineaPrecio')
    const inDescuento = $('facturaDescuento')
    const tbody = $('tbodyLineas')
    const sinLineas = $('sinLineas')
    const cajaError = $('errorFactura')
    const cajaAviso = $('avisoFactura')
    const btnGuardar = $('btnGuardarBorrador')
    const btnGenerar = $('btnGenerar')

    let catalogo = []
    let clientes = []
    let mascotas = []

    // El borrador que se está editando. id = null mientras todavía no se ha guardado.
    let factura = nuevaVacia()

    function nuevaVacia() {
        return { id: null, lineas: [] }
    }

    // ---------- Listas desplegables ----------
    async function cargarListas() {
        const [rCat, rCli, rMas] = await Promise.all([
            supabase.from('catalogo_servicios').select('id, nombre, descripcion, precio').order('nombre', { ascending: true }),
            supabase.from('clientes').select('documento, nombre_completo').order('nombre_completo', { ascending: true }),
            supabase.from('mascotas').select('*'),
        ])

        if (rCat.error || rCli.error || rMas.error) {
            console.error(rCat.error || rCli.error || rMas.error)
            mostrarError('No se pudieron cargar los clientes o servicios.')
            return
        }

        catalogo = rCat.data
        clientes = rCli.data
        mascotas = rMas.data

        selCliente.innerHTML =
            '<option value="">Selecciona un cliente…</option>' +
            clientes.map((c) => `<option value="${escapar(c.documento)}">${escapar(c.nombre_completo ?? '')} (${escapar(c.documento)})</option>`).join('')

        selServicio.innerHTML =
            '<option value="">Selecciona un servicio…</option>' +
            catalogo.map((s) => `<option value="${escapar(s.id)}">${escapar(s.nombre)}</option>`).join('')
    }

    // Los ejemplares que se pueden elegir son los del cliente seleccionado
    function llenarEjemplares(documento) {
        const suyos = mascotas.filter((m) => m.documento_cliente === documento)

        if (!documento) {
            selEjemplar.innerHTML = '<option value="">Primero elige un cliente</option>'
            selEjemplar.disabled = true
        } else if (suyos.length === 0) {
            selEjemplar.innerHTML = '<option value="">Este cliente no tiene ejemplares</option>'
            selEjemplar.disabled = true
        } else {
            selEjemplar.innerHTML =
                '<option value="">Selecciona un ejemplar…</option>' +
                suyos.map((m) => `<option value="${escapar(m.id)}">${escapar(m['nombre paciente'])}</option>`).join('')
            selEjemplar.disabled = false
        }
    }

    // Las líneas guardan ejemplares del cliente anterior: si se cambia de cliente hay que vaciarlas
    let clienteActual = ''

    selCliente.addEventListener('change', async () => {
        if (factura.lineas.length > 0 && selCliente.value !== clienteActual) {
            const seguro = await confirmar(
                'Al cambiar de cliente se quitan los servicios ya agregados, porque pertenecen a ejemplares del otro cliente. ¿Continuar?',
                'Cambiar cliente'
            )
            if (!seguro) {
                selCliente.value = clienteActual   // se devuelve al cliente anterior
                return
            }
            factura.lineas = []
            pintarLineas()
        }
        clienteActual = selCliente.value
        llenarEjemplares(clienteActual)
    })

    // Al elegir un servicio del catálogo se rellena su precio (se puede cambiar para esta factura)
    selServicio.addEventListener('change', () => {
        const servicio = catalogo.find((s) => s.id === selServicio.value)
        inPrecio.value = servicio?.precio ?? ''
    })

    // ---------- Líneas de servicios ----------
    const nombreEjemplar = (id) => mascotas.find((m) => String(m.id) === String(id))?.['nombre paciente'] ?? '—'

    function calcularTotales() {
        const subtotal = factura.lineas.reduce((t, l) => t + l.cantidad * l.precio_unitario, 0)
        const descuento = Math.max(0, Number(inDescuento.value) || 0)
        return { subtotal, descuento, total: Math.max(0, subtotal - descuento) }
    }

    function pintarLineas() {
        sinLineas.hidden = factura.lineas.length > 0

        tbody.innerHTML = factura.lineas.map((l, i) => `
            <tr>
                <td>${formatoFecha(l.fecha_servicio)}</td>
                <td>${escapar(nombreEjemplar(l.mascota_id))}</td>
                <td>${escapar(l.descripcion)}</td>
                <td>${l.cantidad}</td>
                <td>${pesos(l.precio_unitario)}</td>
                <td>${pesos(l.cantidad * l.precio_unitario)}</td>
                <td>
                    <button type="button" class="icon-btn" data-quitar="${i}" title="Quitar servicio" aria-label="Quitar ${escapar(l.descripcion)}">
                        <i data-lucide="trash-2" class="icono"></i>
                    </button>
                </td>
            </tr>`).join('')

        if (window.lucide) lucide.createIcons()
        pintarTotales()
    }

    function pintarTotales() {
        const t = calcularTotales()
        $('totalSubtotal').textContent = pesos(t.subtotal)
        $('totalFinal').textContent = pesos(t.total)
    }

    $('btnAgregarLinea').addEventListener('click', () => {
        ocultarMensajes()

        const servicio = catalogo.find((s) => s.id === selServicio.value)
        const cantidad = Number(inCantidad.value)
        const precio = Number(inPrecio.value)

        if (!selEjemplar.value) return mostrarError('Elige el ejemplar al que se le hizo el servicio.')
        if (!servicio) return mostrarError('Elige el servicio que quieres agregar.')
        if (!inFecha.value) return mostrarError('Indica la fecha en que se realizó el servicio.')
        if (!(cantidad > 0)) return mostrarError('La cantidad debe ser mayor a 0.')
        if (inPrecio.value === '' || precio < 0) return mostrarError('Escribe el valor unitario (0 o más).')

        factura.lineas.push({
            mascota_id: selEjemplar.value,
            servicio_id: servicio.id,
            descripcion: servicio.nombre,       // se guarda el nombre tal cual: si luego cambia el catálogo, la factura no cambia
            fecha_servicio: inFecha.value,
            cantidad,
            precio_unitario: precio,
        })
        // Siempre en orden de fecha (el orden de aparición se mantiene entre fechas iguales)
        factura.lineas.sort((a, b) =>
            a.fecha_servicio.localeCompare(b.fecha_servicio) ||
            nombreEjemplar(a.mascota_id).localeCompare(nombreEjemplar(b.mascota_id)))

        // El ejemplar se deja elegido: lo normal es agregar varios servicios seguidos al mismo ejemplar
        selServicio.value = ''
        inCantidad.value = 1
        inPrecio.value = ''
        pintarLineas()
    })

    // Un solo detector para todos los botones de quitar
    tbody.addEventListener('click', (e) => {
        const boton = e.target.closest('[data-quitar]')
        if (!boton) return
        factura.lineas.splice(Number(boton.dataset.quitar), 1)
        pintarLineas()
    })

    inDescuento.addEventListener('input', pintarTotales)

    // ---------- Mensajes ----------
    function mostrarError(texto) {
        cajaAviso.hidden = true
        cajaError.textContent = texto
        cajaError.hidden = false
    }

    function mostrarAviso(texto) {
        cajaError.hidden = true
        cajaAviso.textContent = texto
        cajaAviso.hidden = false
    }

    function ocultarMensajes() {
        cajaError.hidden = true
        cajaAviso.hidden = true
    }

    function ocupado(si) {
        btnGuardar.disabled = si
        btnGenerar.disabled = si
    }

    // ---------- Validar ----------
    // paraGenerar = true exige todo lo que lleva la factura final
    function validar(paraGenerar) {
        if (!selCliente.value) return 'Elige el cliente.'

        const t = calcularTotales()
        if (t.descuento > t.subtotal) return 'El descuento no puede ser mayor que el subtotal.'

        if (paraGenerar) {
            if (factura.lineas.length === 0) return 'Agrega al menos un servicio.'
        }
        return null
    }

    // ---------- Guardar el borrador ----------
    // Devuelve el id de la factura, o null si algo falló.
    async function guardar() {
        const t = calcularTotales()

        const cabecera = {
            documento_cliente: selCliente.value,
            // Tu columna mascota_id trae un valor aleatorio por defecto: se manda null a propósito,
            // porque el ejemplar ahora va en cada línea (detalle_facturas.mascota_id)
            mascota_id: null,
            fecha_emision: hoyISO(),     // provisional; al generar, la base pone la fecha definitiva
            subtotal: t.subtotal,
            descuento: t.descuento,
            total: t.total,
            estado: 'borrador',
        }

        if (!factura.id) {
            // numero_factura es obligatorio en tu tabla: el borrador lleva uno provisional (BORRADOR-xxxxxxxx)
            // que generar_factura reemplaza por el consecutivo real. Se crea solo al insertar, no al actualizar.
            cabecera.numero_factura = 'BORRADOR-' + crypto.randomUUID().slice(0, 8)
            // .select('id').single() = "devuélveme el id de la fila que acabas de crear"
            const { data, error } = await supabase.from('facturas').insert(cabecera).select('id').single()
            if (error) {
                console.error(error)
                mostrarError('No se pudo guardar el borrador. Intenta de nuevo.')
                return null
            }
            factura.id = data.id
        } else {
            const { error } = await supabase.from('facturas').update(cabecera).eq('id', factura.id)
            if (error) {
                console.error(error)
                mostrarError('No se pudo guardar el borrador. Intenta de nuevo.')
                return null
            }
        }

        // Las líneas se reemplazan: se borran las anteriores y se insertan las actuales
        const { error: errorBorrar } = await supabase.from('detalle_facturas').delete().eq('factura_id', factura.id)
        if (errorBorrar) {
            console.error(errorBorrar)
            mostrarError('No se pudieron guardar los servicios. Intenta de nuevo.')
            return null
        }

        if (factura.lineas.length > 0) {
            const { error: errorLineas } = await supabase.from('detalle_facturas').insert(
                factura.lineas.map((l) => ({
                    factura_id: factura.id,
                    mascota_id: l.mascota_id,
                    servicio_id: l.servicio_id,
                    descripcion: l.descripcion,
                    fecha_servicio: l.fecha_servicio,
                    cantidad: l.cantidad,
                    precio_unitario: l.precio_unitario,
                    descuento: 0,
                    total: l.cantidad * l.precio_unitario,
                }))
            )
            if (errorLineas) {
                console.error(errorLineas)
                mostrarError('No se pudieron guardar los servicios. Intenta de nuevo.')
                return null
            }
        }

        marcarComoBorrador()
        return factura.id
    }

    btnGuardar.addEventListener('click', async () => {
        ocultarMensajes()
        const problema = validar(false)
        if (problema) return mostrarError(problema)

        ocupado(true)
        const id = await guardar()
        ocupado(false)

        if (id) {
            mostrarAviso('Borrador guardado. Puedes seguir después desde la pestaña Facturas.')
            alCambiar()
        }
    })

    // ---------- Generar ----------
    btnGenerar.addEventListener('click', async () => {
        ocultarMensajes()
        const problema = validar(true)
        if (problema) return mostrarError(problema)

        const seguro = await confirmar(
            'Se asignará el número consecutivo y la factura ya no se podrá editar. ¿Generarla ahora?',
            'Generar factura'
        )
        if (!seguro) return

        ocupado(true)
        const id = await guardar()

        if (id) {
            // La función generar_factura (SQL) entrega el número sin repetirlo nunca
            const { error } = await supabase.rpc('generar_factura', { p_factura_id: id })
            if (error) {
                console.error(error)
                mostrarError(`No se pudo generar la factura: ${error.message}`)
                ocupado(false)
                return
            }

            limpiar()
            ocupado(false)
            await alGenerar(id)
            return
        }
        ocupado(false)
    })

    // ---------- Empezar de cero / continuar un borrador ----------
    function marcarComoBorrador() {
        $('tituloFactura').textContent = 'Editando borrador'
        $('etiquetaBorrador').hidden = false
        $('btnFacturaEnBlanco').hidden = false
    }

    function limpiar() {
        factura = nuevaVacia()
        selCliente.value = ''
        clienteActual = ''
        llenarEjemplares('')
        selServicio.value = ''
        inFecha.value = hoyISO()
        inCantidad.value = 1
        inPrecio.value = ''
        inDescuento.value = ''
        $('tituloFactura').textContent = 'Nueva factura'
        $('etiquetaBorrador').hidden = true
        $('btnFacturaEnBlanco').hidden = true
        ocultarMensajes()
        pintarLineas()
    }

    $('btnFacturaEnBlanco').addEventListener('click', limpiar)

    // Carga un borrador guardado para seguir editándolo
    async function cargar(id) {
        await cargarListas()   // por si hay clientes o servicios nuevos

        const [rFactura, rDetalle] = await Promise.all([
            supabase.from('facturas').select('*').eq('id', id).single(),
            supabase.from('detalle_facturas').select('*').eq('factura_id', id).order('fecha_servicio', { ascending: true }),
        ])

        if (rFactura.error || rDetalle.error || rFactura.data.estado !== 'borrador') {
            console.error(rFactura.error || rDetalle.error)
            mostrarError('No se pudo abrir ese borrador.')
            return
        }

        const f = rFactura.data
        factura = {
            id: f.id,
            lineas: rDetalle.data.map((d) => ({
                mascota_id: d.mascota_id ?? f.mascota_id,   // facturas viejas: el ejemplar estaba en la cabecera
                servicio_id: d.servicio_id,
                descripcion: d.descripcion,
                fecha_servicio: d.fecha_servicio,
                cantidad: Number(d.cantidad),
                precio_unitario: Number(d.precio_unitario),
            })),
        }

        selCliente.value = f.documento_cliente
        clienteActual = f.documento_cliente
        llenarEjemplares(f.documento_cliente)
        inDescuento.value = Number(f.descuento) || ''
        ocultarMensajes()
        marcarComoBorrador()
        pintarLineas()
    }

    // ---------- Arranque ----------
    inFecha.value = hoyISO()
    pintarLineas()
    cargarListas()

    return { cargar }
}
