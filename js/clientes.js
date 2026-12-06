// Página de clientes: lista leída desde Supabase. Las ventanas de "Nuevo cliente" / "Nuevo ejemplar" viven en modales.js.
import { supabase } from './supabase.js'
import { iniciarModales } from './modales.js'
import { escapar } from './utilidades.js'

// ---------- 1. ¿Hay sesión iniciada? ----------
// Sin sesión, las reglas RLS no dejarían leer ni guardar nada: se devuelve al login.
const { data: { session } } = await supabase.auth.getSession()

if (!session) {
    window.location.replace('index.html')
} else {
    iniciar()
}

function iniciar() {
    const cuerpoTabla = document.querySelector('.tabla tbody')
    const totalClientes = document.getElementById('totalClientes')
    const nuevosMes = document.getElementById('nuevosMes')
    const conMascotas = document.getElementById('conMascotas')
    const resumenLista = document.getElementById('resumenLista')

    // ---------- 2. Utilidades ----------

    // "Carlos Restrepo" -> "CR"
    const iniciales = (nombre) =>
        nombre.trim().split(/\s+/).slice(0, 2).map((p) => p[0].toUpperCase()).join('')

    const fechaCorta = (iso) =>
        new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })

    // ---------- 3. Leer clientes de la base ----------
    // Cada cliente queda como { documento, nombre_completo, telefono, email, direccion, created_at, mascotas }
    // donde "mascotas" es un número que calculamos aquí.
    let clientes = []

    async function cargarClientes() {
        // Las dos consultas son independientes: se lanzan a la vez y se espera a que terminen ambas
        const [resClientes, resMascotas] = await Promise.all([
            supabase
                .from('clientes')
                .select('documento, nombre_completo, telefono, email, created_at')
                .order('nombre_completo', { ascending: true }),
            supabase.from('mascotas').select('documento_cliente')
        ])

        if (resClientes.error || resMascotas.error) {
            console.error(resClientes.error || resMascotas.error)
            resumenLista.textContent = 'No se pudieron cargar los clientes.'
            return
        }

        // Un ejemplar pertenece a un cliente cuando documento_cliente == documento del cliente.
        // Se cuenta cuántos ejemplares hay por documento: { '123': 2, '456': 1 }
        const conteo = {}
        for (const m of resMascotas.data) {
            conteo[m.documento_cliente] = (conteo[m.documento_cliente] ?? 0) + 1
        }

        clientes = resClientes.data.map((c) => ({ ...c, mascotas: conteo[c.documento] ?? 0 }))
        pintarTabla()
    }

    function pintarTabla() {
        const hoy = new Date()
        totalClientes.textContent = clientes.length
        conMascotas.textContent = clientes.filter((c) => c.mascotas > 0).length
        nuevosMes.textContent = clientes.filter((c) => {
            const f = new Date(c.created_at)
            return f.getMonth() === hoy.getMonth() && f.getFullYear() === hoy.getFullYear()
        }).length
        resumenLista.textContent =
            clientes.length === 1 ? 'Mostrando 1 cliente' : `Mostrando ${clientes.length} clientes`

        if (clientes.length === 0) {
            cuerpoTabla.innerHTML =
                '<tr><td colspan="7" data-label="" class="sin-resultados">Aún no hay clientes. Usa “Nuevo cliente” para crear el primero.</td></tr>'
            return
        }

        cuerpoTabla.innerHTML = clientes.map((c) => {
            const nombre = c.nombre_completo ?? c.documento   // si no tiene nombre, se muestra el documento
            return `
            <tr>
                <td><div class="cliente"><span class="avatar">${escapar(iniciales(nombre))}</span>${escapar(nombre)}</div></td>
                <td>${escapar(c.documento)}</td>
                <td>${escapar(c.telefono ?? '—')}</td>
                <td>${escapar(c.email ?? '—')}</td>
                <td><span class="chip-mascotas"><span class="icono icono-ejemplar" aria-hidden="true"></span>${c.mascotas}</span></td>
                <td>${fechaCorta(c.created_at)}</td>
                <td>
                    <div class="acciones">
                        <button type="button" class="icon-btn" title="Ver"><i data-lucide="eye" class="icono"></i></button>
                        <button type="button" class="icon-btn" title="Editar"><i data-lucide="pencil" class="icono"></i></button>
                        <button type="button" class="icon-btn" title="Eliminar"><i data-lucide="trash-2" class="icono"></i></button>
                    </div>
                </td>
            </tr>`
        }).join('')

        // Los iconos nuevos son etiquetas <i data-lucide>: hay que pedirle a Lucide que los dibuje
        if (window.lucide) lucide.createIcons()
    }

    // ---------- 4. Ventanas emergentes ----------
    // Cuando se guarda un cliente o un ejemplar, se vuelve a cargar la lista (y sus números)
    const { abrirCliente, abrirEjemplar } = iniciarModales({ alGuardar: cargarClientes })

    document.getElementById('btnNuevoCliente').addEventListener('click', abrirCliente)
    document.getElementById('btnNuevaMascota').addEventListener('click', () => abrirEjemplar())

    // ---------- 5. Arranque ----------
    cargarClientes()
}
