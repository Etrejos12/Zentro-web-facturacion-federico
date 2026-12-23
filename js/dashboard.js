// Página de inicio: números del resumen leídos desde Supabase.
import { supabase } from './supabase.js'
import { iniciarModales } from './modales.js'
import { iniciarServicios } from './servicios.js'
import { escapar, pesos } from './utilidades.js'

// Sin sesión no hay permiso para leer: se devuelve al login
const { data: { session } } = await supabase.auth.getSession()

if (!session) {
    window.location.replace('index.html')
} else {
    cargarResumen()
    cargarPendientes()
    iniciarAccionesRapidas()
}

// Cuenta filas de una tabla sin traerlas: count 'exact' pide el número,
// head: true evita enviar los datos. "filtrar" recibe la consulta para añadirle condiciones.
async function contar(tabla, columna, filtrar = (consulta) => consulta) {
    const consulta = supabase.from(tabla).select(columna, { count: 'exact', head: true })
    const { count, error } = await filtrar(consulta)

    if (error) {
        console.error(error)
        return null
    }
    return count
}

function escribir(id, valor) {
    // Si falló (null) se deja lo que ya estaba en pantalla
    if (valor !== null) document.getElementById(id).textContent = valor
}

async function cargarResumen() {
    // Primer día del mes actual y del siguiente, como texto AAAA-MM-DD (así guarda fechas la columna date)
    const hoy = new Date()
    const dos = (n) => String(n).padStart(2, '0')
    const inicioMes = `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}-01`
    const siguiente = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1)
    const inicioSiguiente = `${siguiente.getFullYear()}-${dos(siguiente.getMonth() + 1)}-01`

    // Las dos cuentas no dependen una de otra: se lanzan a la vez
    const [clientes, facturasMes] = await Promise.all([
        contar('clientes', 'documento'),
        contar('facturas', 'id', (q) => q.gte('fecha_emision', inicioMes).lt('fecha_emision', inicioSiguiente))
    ])

    escribir('totalClientes', clientes)
    escribir('facturasMes', facturasMes)
}

// Máximo de filas visibles en el panel (el total siempre suma TODAS las pendientes)
const MAX_PENDIENTES = 5

// Días enteros desde una fecha AAAA-MM-DD hasta hoy. Se compara a mediodía para evitar saltos por zona horaria.
function diasDesde(fechaISO) {
    const [a, m, d] = String(fechaISO).slice(0, 10).split('-').map(Number)
    const emitida = new Date(a, m - 1, d, 12)
    const hoy = new Date()
    hoy.setHours(12, 0, 0, 0)
    return Math.round((hoy - emitida) / 86400000)
}

function textoAntiguedad(dias) {
    if (dias <= 0) return 'Emitida hoy'
    if (dias === 1) return 'Emitida ayer'
    return `Emitida hace ${dias} días`
}

// Facturas con estado "pendiente": las más antiguas primero, porque son las más urgentes de cobrar
async function cargarPendientes() {
    const [rFacturas, rClientes] = await Promise.all([
        supabase.from('facturas').select('*').eq('estado', 'pendiente').order('fecha_emision', { ascending: true }),
        supabase.from('clientes').select('documento, nombre_completo'),
    ])

    if (rFacturas.error || rClientes.error) {
        console.error(rFacturas.error || rClientes.error)
        return
    }

    const nombre = Object.fromEntries(rClientes.data.map((c) => [c.documento, c.nombre_completo]))
    const lista = document.getElementById('cobrosLista')
    const total = rFacturas.data.reduce((suma, f) => suma + Number(f.total || 0), 0)

    document.getElementById('totalPendiente').textContent = pesos(total)
    document.getElementById('cobrosVacio').hidden = rFacturas.data.length > 0

    const filas = rFacturas.data.slice(0, MAX_PENDIENTES).map((f) => {
        const dias = diasDesde(f.fecha_emision)
        const antigua = dias >= 30      // desde 30 días se marca en rojo
        return `
            <li class="vidrio-interno cobro">
                <div class="cobro-info">
                    <span class="cobro-icono${antigua ? ' vencido' : ''}"><i data-lucide="${antigua ? 'alert-circle' : 'clock'}" class="icono"></i></span>
                    <div>
                        <strong>${escapar(nombre[f.documento_cliente] ?? f.documento_cliente)}</strong>
                        <small>${escapar(f.numero_factura)} · ${textoAntiguedad(dias)}</small>
                    </div>
                </div>
                <span class="monto${antigua ? ' vencido' : ''}">${pesos(f.total)}</span>
            </li>`
    })

    const resto = rFacturas.data.length - MAX_PENDIENTES
    if (resto > 0) filas.push(`<li class="cobros-mas">y ${resto} más en Facturas</li>`)

    lista.innerHTML = filas.join('')
    window.lucide?.createIcons()    // dibuja los iconos de las filas recién creadas
}

// Las acciones rápidas de crear cliente y ejemplar abren la ventana emergente en esta misma página
function iniciarAccionesRapidas() {
    // Al guardar, se vuelven a calcular los números del resumen
    const { abrirCliente, abrirEjemplar } = iniciarModales({ alGuardar: () => { cargarResumen(); cargarPendientes() } })

    // Los accesos son enlaces <a href="#">: preventDefault evita que el navegador salte al inicio de la página
    document.getElementById('accionNuevoCliente').addEventListener('click', (e) => {
        e.preventDefault()
        abrirCliente()
    })

    document.getElementById('accionNuevoEjemplar').addEventListener('click', (e) => {
        e.preventDefault()
        abrirEjemplar()
    })

    // "Servicios" abre la ventana para crear o editar los servicios del catálogo
    const { abrirServicios } = iniciarServicios()

    document.getElementById('accionServicios').addEventListener('click', (e) => {
        e.preventDefault()
        abrirServicios()
    })
}
