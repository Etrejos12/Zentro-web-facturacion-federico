// Página de inicio: números del resumen leídos desde Supabase.
import { supabase } from './supabase.js'
import { iniciarModales } from './modales.js'
import { iniciarServicios } from './servicios.js'

// Sin sesión no hay permiso para leer: se devuelve al login
const { data: { session } } = await supabase.auth.getSession()

if (!session) {
    window.location.replace('index.html')
} else {
    cargarResumen()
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

// Las acciones rápidas de crear cliente y ejemplar abren la ventana emergente en esta misma página
function iniciarAccionesRapidas() {
    // Al guardar, se vuelven a calcular los números del resumen
    const { abrirCliente, abrirEjemplar } = iniciarModales({ alGuardar: cargarResumen })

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
