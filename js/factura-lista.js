// Listados de facturas (Resumen y pestaña "Facturas") y los números de las tarjetas del Resumen.
import { supabase } from './supabase.js'
import { escapar, pesos, formatoFecha } from './utilidades.js'
import { confirmar } from './confirmar.js'

const ETIQUETAS = { borrador: 'Borrador', pendiente: 'Pendiente', pagada: 'Pagada' }

export function iniciarLista({ alVer, alContinuar }) {
    const tbodyRecientes = document.getElementById('tbodyRecientes')
    const tbodyTodas = document.getElementById('tbodyTodas')
    const sinResultados = document.getElementById('sinResultados')
    const sinResultadosTodas = document.getElementById('sinResultadosTodas')

    let facturas = []

    // ---------- Leer ----------
    async function recargar() {
        // Tres consultas independientes: se lanzan a la vez
        const [rFacturas, rClientes, rMascotas, rLineas] = await Promise.all([
            supabase.from('facturas').select('*').order('fecha_emision', { ascending: false }),
            supabase.from('clientes').select('documento, nombre_completo'),
            supabase.from('mascotas').select('*'),
            supabase.from('detalle_facturas').select('factura_id, mascota_id'),
        ])

        const fallo = rFacturas.error || rClientes.error || rMascotas.error || rLineas.error
        if (fallo) {
            console.error(fallo)
            return
        }

        // Diccionarios para buscar rápido: { documento: nombre } y { id: nombre del ejemplar }
        const nombreCliente = Object.fromEntries(rClientes.data.map((c) => [c.documento, c.nombre_completo]))
        const nombreEjemplar = Object.fromEntries(rMascotas.data.map((m) => [String(m.id), m['nombre paciente']]))

        // Ejemplares distintos de cada factura: { idFactura: Set de mascota_id }
        const porFactura = {}
        for (const l of rLineas.data) {
            if (l.mascota_id) (porFactura[l.factura_id] ??= new Set()).add(String(l.mascota_id))
        }

        facturas = rFacturas.data.map((f) => ({
            ...f,
            estado: f.estado ?? 'borrador',
            cliente: nombreCliente[f.documento_cliente] ?? f.documento_cliente,
            ejemplar: [...(porFactura[f.id] ?? (f.mascota_id ? [String(f.mascota_id)] : []))]
                .map((id) => nombreEjemplar[id] ?? '—').join(', ') || '—',
        }))

        pintar()
        pintarNumeros()
    }

    // ---------- Dibujar ----------
    function filaHtml(f) {
        const acciones = {
            borrador: `
                <button type="button" class="icon-btn" data-accion="continuar" title="Continuar editando"><i data-lucide="pencil" class="icono"></i></button>
                <button type="button" class="icon-btn" data-accion="eliminar" title="Eliminar borrador"><i data-lucide="trash-2" class="icono"></i></button>`,
            pendiente: `
                <button type="button" class="icon-btn" data-accion="ver" title="Ver y descargar"><i data-lucide="eye" class="icono"></i></button>
                <button type="button" class="icon-btn" data-accion="pagar" title="Marcar como pagada"><i data-lucide="check-circle" class="icono"></i></button>
                <button type="button" class="icon-btn" data-accion="eliminar" title="Eliminar factura"><i data-lucide="trash-2" class="icono"></i></button>`,
            pagada: `
                <button type="button" class="icon-btn" data-accion="ver" title="Ver y descargar"><i data-lucide="eye" class="icono"></i></button>
                <button type="button" class="icon-btn" data-accion="eliminar" title="Eliminar factura"><i data-lucide="trash-2" class="icono"></i></button>`,
        }[f.estado] ?? ''

        return `
            <tr data-id="${escapar(f.id)}" data-estado="${escapar(f.estado)}">
                <td><strong>${f.estado === 'borrador' ? 'Sin número' : escapar(f.numero_factura)}</strong></td>
                <td>${escapar(f.cliente)}</td>
                <td><span class="con-icono"><span class="icono icono-ejemplar" aria-hidden="true"></span>${escapar(f.ejemplar)}</span></td>
                <td>${formatoFecha(f.fecha_emision)}</td>
                <td>${pesos(f.total)}</td>
                <td><span class="estado ${escapar(f.estado)}">${ETIQUETAS[f.estado] ?? escapar(f.estado)}</span></td>
                <td><div class="acciones">${acciones}</div></td>
            </tr>`
    }

    // Redibuja las dos tablas aplicando los filtros que estén puestos en pantalla
    function pintar() {
        llenarPeriodos()
        filtrarResumen()
        filtrarTodas()
    }

    // ---------- Números de las tarjetas del Resumen ----------
    function pintarNumeros() {
        const hoy = new Date()
        const prefijoMes = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`

        const generadas = facturas.filter((f) => f.estado !== 'borrador')
        const delMes = generadas.filter((f) => (f.fecha_emision ?? '').startsWith(prefijoMes))
        const suma = (lista) => lista.reduce((t, f) => t + Number(f.total || 0), 0)

        // La más reciente = la de número más alto (numeric: true compara FV-0099 y FV-0100 como números)
        const ultima = [...generadas].sort((a, b) => String(b.numero_factura).localeCompare(String(a.numero_factura), 'es', { numeric: true }))[0]

        document.getElementById('statMes').textContent = delMes.length
        document.getElementById('statTotal').textContent = pesos(suma(delMes))
        document.getElementById('statPendiente').textContent = pesos(suma(facturas.filter((f) => f.estado === 'pendiente')))
        document.getElementById('statUltima').textContent = ultima?.numero_factura ?? '—'
    }

    // ---------- Buscar y filtrar ----------
    // Los filtros se aplican sobre los DATOS (el arreglo "facturas"), no sobre las filas ya dibujadas:
    // así el Resumen también encuentra facturas que no están entre las 5 más recientes.

    // Quita tildes y mayúsculas: "Gómez" y "gomez" son iguales
    const limpiar = (texto) =>
        String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

    // "2026-11" -> "Noviembre 2026"
    function nombrePeriodo(aaaamm) {
        const [a, m] = aaaamm.split('-').map(Number)
        const mes = new Date(a, m - 1, 1).toLocaleDateString('es-CO', { month: 'long' })
        return `${mes.charAt(0).toUpperCase()}${mes.slice(1)} ${a}`
    }

    // Llena los dos selectores de periodo con los meses en los que hay facturas (el más reciente primero)
    // y conserva la opción elegida si sigue existiendo.
    function llenarPeriodos() {
        const meses = [...new Set(facturas.map((f) => String(f.fecha_emision ?? '').slice(0, 7)).filter(Boolean))]
            .sort().reverse()
        const opciones = '<option value="todos">Todos los periodos</option>' +
            meses.map((m) => `<option value="${m}">${nombrePeriodo(m)}</option>`).join('')

        for (const id of ['filtroPeriodo', 'periodoTodas']) {
            const select = document.getElementById(id)
            const elegido = select.value
            select.innerHTML = opciones
            select.value = meses.includes(elegido) ? elegido : 'todos'
        }
    }

    // Facturas que cumplen texto + estado + periodo (las tres condiciones a la vez)
    function aplicarFiltros(texto, estado, periodo) {
        // Cada palabra escrita debe aparecer en alguno de los datos: "ana 0005" encuentra FV-0005 de Ana
        const palabras = limpiar(texto).split(/\s+/).filter(Boolean)
        return facturas.filter((f) => {
            const datos = limpiar(`${f.estado === 'borrador' ? 'sin numero' : f.numero_factura} ${f.cliente} ${f.ejemplar}`)
            return palabras.every((p) => datos.includes(p))
                && (estado === 'todos' || f.estado === estado)
                && (periodo === 'todos' || String(f.fecha_emision ?? '').startsWith(periodo))
        })
    }

    const valor = (id) => document.getElementById(id).value

    function filtrarResumen() {
        const hayFiltro = valor('buscarFactura').trim() !== '' || valor('filtroEstado') !== 'todos' || valor('filtroPeriodo') !== 'todos'
        const encontradas = aplicarFiltros(valor('buscarFactura'), valor('filtroEstado'), valor('filtroPeriodo'))
        // Sin filtros el Resumen muestra solo las 5 más recientes; con filtros, todas las que coincidan
        tbodyRecientes.innerHTML = (hayFiltro ? encontradas : encontradas.slice(0, 5)).map(filaHtml).join('')
        sinResultados.hidden = encontradas.length > 0
        if (window.lucide) lucide.createIcons()
    }

    function filtrarTodas() {
        const encontradas = aplicarFiltros(valor('buscarTodas'), valor('estadoTodas'), valor('periodoTodas'))
        tbodyTodas.innerHTML = encontradas.map(filaHtml).join('')
        sinResultadosTodas.hidden = encontradas.length > 0
        document.getElementById('contadorTodas').textContent =
            encontradas.length === facturas.length
                ? `${facturas.length} ${facturas.length === 1 ? 'factura' : 'facturas'}`
                : `Mostrando ${encontradas.length} de ${facturas.length} facturas`
        if (window.lucide) lucide.createIcons()
    }

    // 'input' = cada letra escrita; 'change' = al elegir otra opción en un <select>
    document.getElementById('buscarFactura').addEventListener('input', filtrarResumen)
    document.getElementById('filtroEstado').addEventListener('change', filtrarResumen)
    document.getElementById('filtroPeriodo').addEventListener('change', filtrarResumen)
    document.getElementById('formFiltros').addEventListener('submit', (e) => {
        e.preventDefault()
        filtrarResumen()
    })
    document.getElementById('formFiltros').addEventListener('reset', () => setTimeout(filtrarResumen))   // "Limpiar": el reset vacía los campos y luego se vuelve a filtrar

    document.getElementById('buscarTodas').addEventListener('input', filtrarTodas)
    document.getElementById('estadoTodas').addEventListener('change', filtrarTodas)
    document.getElementById('periodoTodas').addEventListener('change', filtrarTodas)

    // ---------- Botones de cada fila ----------
    // Un solo detector por tabla (delegación de eventos): data-accion dice qué botón se pulsó
    async function alPulsar(e) {
        const boton = e.target.closest('[data-accion]')
        if (!boton) return

        const id = boton.closest('tr').dataset.id
        const accion = boton.dataset.accion

        if (accion === 'ver') alVer(id)
        if (accion === 'continuar') alContinuar(id)

        if (accion === 'pagar') {
            if (!(await confirmar('¿Marcar esta factura como pagada?', 'Marcar como pagada'))) return
            const { error } = await supabase.from('facturas').update({ estado: 'pagada' }).eq('id', id)
            if (error) console.error(error)
            await recargar()
        }

        if (accion === 'eliminar') {
            const fila = boton.closest('tr')
            const generada = fila.dataset.estado !== 'borrador'
            const numero = fila.querySelector('td strong').textContent

            const mensaje = generada
                ? `¿Eliminar la factura ${numero}? Se borra para siempre y su número no se vuelve a usar (el consecutivo no retrocede).`
                : '¿Eliminar este borrador? No se puede deshacer.'
            if (!(await confirmar(mensaje, 'Eliminar'))) return

            // Primero las líneas y luego la factura: no depende de que la base tenga borrado en cascada
            const { error: errorLineas } = await supabase.from('detalle_facturas').delete().eq('factura_id', id)
            const { error } = errorLineas ? { error: errorLineas } : await supabase.from('facturas').delete().eq('id', id)
            if (error) {
                console.error(error)
                alert('No se pudo eliminar la factura. Intenta de nuevo.')
            }
            await recargar()
        }
    }

    tbodyRecientes.addEventListener('click', alPulsar)
    tbodyTodas.addEventListener('click', alPulsar)

    recargar()
    return { recargar }
}
