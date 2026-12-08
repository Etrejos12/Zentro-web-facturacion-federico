// Página de clientes: lista leída desde Supabase. Las ventanas de "Nuevo cliente" / "Nuevo ejemplar" viven en modales.js.
import { supabase } from './supabase.js'
import { iniciarModales } from './modales.js'
import { escapar, formatoFecha } from './utilidades.js'
import { confirmar } from './confirmar.js'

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

    const modalEjemplares = document.getElementById('modalEjemplares')
    let documentoViendo = null   // cliente cuya ventana de ejemplares está abierta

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
            supabase.from('mascotas').select('*')   // todas las columnas: dos llevan espacio en el nombre
        ])

        if (resClientes.error || resMascotas.error) {
            console.error(resClientes.error || resMascotas.error)
            resumenLista.textContent = 'No se pudieron cargar los clientes.'
            return
        }

        // Un ejemplar pertenece a un cliente cuando documento_cliente == documento del cliente.
        // Se cuenta cuántos ejemplares hay por documento: { '123': 2, '456': 1 }
        // También se guarda la lista completa de ejemplares de cada cliente (para la ventana "Ver").
        const porCliente = {}
        for (const m of resMascotas.data) {
            ;(porCliente[m.documento_cliente] ??= []).push(m)
        }

        clientes = resClientes.data.map((c) => ({
            ...c,
            ejemplares: (porCliente[c.documento] ?? []).sort((a, b) => a['nombre paciente'].localeCompare(b['nombre paciente'])),
            mascotas: (porCliente[c.documento] ?? []).length,
        }))
        pintarTabla()
        if (modalEjemplares.open) pintarEjemplares()   // si la ventana está abierta, se refresca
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
            <tr data-documento="${escapar(c.documento)}">
                <td><div class="cliente"><span class="avatar">${escapar(iniciales(nombre))}</span>${escapar(nombre)}</div></td>
                <td>${escapar(c.documento)}</td>
                <td>${escapar(c.telefono ?? '—')}</td>
                <td>${escapar(c.email ?? '—')}</td>
                <td><span class="chip-mascotas"><span class="icono icono-ejemplar" aria-hidden="true"></span>${c.mascotas}</span></td>
                <td>${fechaCorta(c.created_at)}</td>
                <td>
                    <div class="acciones">
                        <button type="button" class="icon-btn" data-accion="ver" title="Ver ejemplares"><i data-lucide="eye" class="icono"></i></button>
                        <button type="button" class="icon-btn" data-accion="editar" title="Editar cliente"><i data-lucide="pencil" class="icono"></i></button>
                        <button type="button" class="icon-btn" data-accion="eliminar" title="Eliminar cliente"><i data-lucide="trash-2" class="icono"></i></button>
                    </div>
                </td>
            </tr>`
        }).join('')

        // Los iconos nuevos son etiquetas <i data-lucide>: hay que pedirle a Lucide que los dibuje
        if (window.lucide) lucide.createIcons()
    }

    // ---------- 4. Ventana "Ejemplares del cliente" ----------
    const edadTexto = (iso) => {
        if (!iso) return 'Sin fecha de nacimiento'
        return `Nació el ${formatoFecha(iso)}`
    }

    function pintarEjemplares() {
        const cliente = clientes.find((c) => c.documento === documentoViendo)
        if (!cliente) return

        document.getElementById('nombreClienteEjemplares').textContent = `Ejemplares de ${cliente.nombre_completo ?? cliente.documento}`
        document.getElementById('datosClienteEjemplares').textContent = `Documento ${cliente.documento}`
        document.getElementById('sinEjemplares').hidden = cliente.ejemplares.length > 0

        document.getElementById('listaEjemplares').innerHTML = cliente.ejemplares.map((m) => `
            <li class="item-ejemplar">
                <span class="icono icono-ejemplar" aria-hidden="true"></span>
                <div>
                    <strong>${escapar(m['nombre paciente'])}</strong>
                    <small>${escapar(edadTexto(m['fecha nacimiento']))}</small>
                </div>
                <button type="button" class="icon-btn" data-editar-ejemplar="${escapar(m.id)}"
                        title="Editar ejemplar" aria-label="Editar ${escapar(m['nombre paciente'])}">
                    <i data-lucide="pencil" class="icono"></i>
                </button>
            </li>`).join('')

        if (window.lucide) lucide.createIcons()
    }

    modalEjemplares.querySelectorAll('[data-cerrar]').forEach((b) => b.addEventListener('click', () => modalEjemplares.close()))
    modalEjemplares.addEventListener('click', (e) => { if (e.target === modalEjemplares) modalEjemplares.close() })

    // ---------- 5. Ventanas emergentes ----------
    // Cuando se guarda un cliente o un ejemplar, se vuelve a cargar la lista (y sus números)
    const { abrirCliente, abrirEjemplar } = iniciarModales({ alGuardar: cargarClientes })

    document.getElementById('btnNuevoCliente').addEventListener('click', () => abrirCliente())
    document.getElementById('btnNuevaMascota').addEventListener('click', () => abrirEjemplar())

    // Un solo detector para los botones Ver / Editar de todas las filas
    cuerpoTabla.addEventListener('click', (e) => {
        const boton = e.target.closest('[data-accion]')
        if (!boton) return
        const documento = boton.closest('tr').dataset.documento
        const cliente = clientes.find((c) => c.documento === documento)
        if (!cliente) return

        if (boton.dataset.accion === 'editar') abrirCliente(cliente)
        if (boton.dataset.accion === 'eliminar') eliminarCliente(cliente)
        if (boton.dataset.accion === 'ver') {
            documentoViendo = documento
            pintarEjemplares()
            modalEjemplares.showModal()
        }
    })

    // ---------- Eliminar cliente ----------
    async function eliminarCliente(cliente) {
        const nombre = cliente.nombre_completo ?? cliente.documento

        // Se cuentan las facturas para que la advertencia diga exactamente qué se va a perder
        const { data: facturas, error: errorCuenta } = await supabase
            .from('facturas')
            .select('id')
            .eq('documento_cliente', cliente.documento)
        if (errorCuenta) {
            console.error(errorCuenta)
            alert('No se pudo revisar las facturas de este cliente. Intenta de nuevo.')
            return
        }

        const nEjemplares = cliente.ejemplares.length
        const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`

        const mensaje =
            `¿Seguro que quieres eliminar a ${nombre}? ` +
            `Se borrarán también para siempre ${plural(nEjemplares, 'ejemplar', 'ejemplares')} ` +
            `y ${plural(facturas.length, 'factura', 'facturas')} relacionadas con este cliente ` +
            '(incluidas las ya generadas o pagadas). Esta acción no se puede deshacer.'

        // El tercer valor (true) pinta el botón de rojo
        if (!(await confirmar(mensaje, 'Sí, eliminar todo', true))) return

        // rpc() llama a la función eliminar_cliente de la base: borra todo junto o no borra nada
        const { error } = await supabase.rpc('eliminar_cliente', { p_documento: cliente.documento })
        if (error) {
            console.error(error)
            alert('No se pudo eliminar el cliente. Intenta de nuevo.')
            return
        }

        if (modalEjemplares.open && documentoViendo === cliente.documento) modalEjemplares.close()
        await cargarClientes()
    }

    // Dentro de la ventana de ejemplares: editar uno o agregar otro (se abre encima de esta ventana)
    document.getElementById('listaEjemplares').addEventListener('click', (e) => {
        const boton = e.target.closest('[data-editar-ejemplar]')
        if (!boton) return
        const cliente = clientes.find((c) => c.documento === documentoViendo)
        const ejemplar = cliente?.ejemplares.find((m) => String(m.id) === boton.dataset.editarEjemplar)
        if (ejemplar) abrirEjemplar(documentoViendo, ejemplar)
    })

    document.getElementById('btnAgregarEjemplarCliente').addEventListener('click', () => abrirEjemplar(documentoViendo))

    // ---------- 6. Arranque ----------
    cargarClientes()
}
