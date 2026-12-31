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

    // ---------- Búsqueda y orden ----------
    const buscador = document.getElementById('buscador')
    const selectorOrden = document.getElementById('orden')

    // Quita tildes y mayúsculas: "Gómez" y "gomez" se consideran iguales.
    // normalize('NFD') separa la letra de su tilde y el replace borra las tildes sueltas.
    const limpiar = (texto) =>
        String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

    // Un cliente coincide si CADA palabra escrita aparece en alguno de sus datos
    // (así "ana 300" encuentra a Ana con teléfono 300...). También se busca por nombre de ejemplar.
    function coincide(c, palabras) {
        const datos = limpiar([
            c.nombre_completo, c.documento, c.telefono, c.email,
            ...c.ejemplares.map((m) => m['nombre paciente']),
        ].join(' '))
        return palabras.every((p) => datos.includes(p))
    }

    // ---------- Paginación ----------
    const POR_PAGINA = 10
    let pagina = 1        // página que se está viendo (empieza en 1)
    const contenedorPaginas = document.getElementById('paginacion')

    // Números a mostrar: siempre la primera, la última y la actual con sus vecinas; el resto se resume en "…"
    // Ej. con 30 páginas estando en la 15:  1 … 14 15 16 … 30
    function numerosVisibles(total) {
        const nums = new Set([1, total, pagina - 1, pagina, pagina + 1].filter((n) => n >= 1 && n <= total))
        const orden = [...nums].sort((a, b) => a - b)
        const salida = []
        orden.forEach((n, i) => {
            if (i > 0 && n - orden[i - 1] > 1) salida.push('…')
            salida.push(n)
        })
        return salida
    }

    function pintarPaginacion(total) {
        // Con una sola página no hace falta mostrar controles
        if (total <= 1) { contenedorPaginas.innerHTML = ''; return }

        const boton = (contenido, destino, extra = '') =>
            `<button type="button" class="pag ${extra}" data-pagina="${destino}">${contenido}</button>`

        contenedorPaginas.innerHTML =
            `<button type="button" class="pag" data-pagina="${pagina - 1}" aria-label="Página anterior" ${pagina === 1 ? 'disabled' : ''}><i data-lucide="chevron-left" class="icono"></i></button>` +
            numerosVisibles(total).map((n) => n === '…'
                ? '<span class="puntos">…</span>'
                : boton(n, n, n === pagina ? 'activa' : '')
            ).join('') +
            `<button type="button" class="pag" data-pagina="${pagina + 1}" aria-label="Página siguiente" ${pagina === total ? 'disabled' : ''}><i data-lucide="chevron-right" class="icono"></i></button>`
    }

    // Un solo oyente para todos los botones (delegación): data-pagina dice a qué página ir
    contenedorPaginas.addEventListener('click', (e) => {
        const b = e.target.closest('[data-pagina]')
        if (!b || b.disabled) return
        pagina = Number(b.dataset.pagina)
        pintarTabla()
    })

    const ordenar = {
        az: (a, b) => limpiar(a.nombre_completo ?? a.documento).localeCompare(limpiar(b.nombre_completo ?? b.documento)),
        za: (a, b) => ordenar.az(b, a),
        reciente: (a, b) => new Date(b.created_at) - new Date(a.created_at),
    }

    // Lista que realmente se dibuja: los clientes filtrados y ordenados
    function clientesVisibles() {
        const palabras = limpiar(buscador.value).split(/\s+/).filter(Boolean)
        return clientes.filter((c) => coincide(c, palabras)).sort(ordenar[selectorOrden.value])
    }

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

        const todos = clientesVisibles()
        const totalPaginas = Math.max(1, Math.ceil(todos.length / POR_PAGINA))
        pagina = Math.min(pagina, totalPaginas)     // si se borró el último cliente de la página, se retrocede
        const visibles = todos.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)
        pintarPaginacion(totalPaginas)
        const filtrando = buscador.value.trim() !== ''
        const desde = (pagina - 1) * POR_PAGINA + 1
        const rango = todos.length <= POR_PAGINA ? `${todos.length}` : `${desde}–${desde + visibles.length - 1}`
        resumenLista.textContent = todos.length === 0 ? 'Mostrando 0 clientes'
            : todos.length === 1 ? 'Mostrando 1 cliente'
            : filtrando ? `Mostrando ${rango} de ${todos.length} resultados (${clientes.length} clientes en total)`
            : todos.length <= POR_PAGINA ? `Mostrando ${todos.length} clientes`
            : `Mostrando ${rango} de ${todos.length} clientes`

        if (visibles.length === 0) {
            const mensaje = filtrando
                ? 'Ningún cliente coincide con la búsqueda.'
                : 'Aún no hay clientes. Usa “Nuevo cliente” para crear el primero.'
            cuerpoTabla.innerHTML = `<tr><td colspan="7" data-label="" class="sin-resultados">${mensaje}</td></tr>`
            return
        }

        cuerpoTabla.innerHTML = visibles.map((c) => {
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

    // 'input' se dispara con cada letra (y al pulsar la X del campo de búsqueda); 'change' al elegir otro orden
    // Al cambiar la búsqueda o el orden se vuelve a la página 1
    const reiniciar = () => { pagina = 1; pintarTabla() }
    buscador.addEventListener('input', reiniciar)
    selectorOrden.addEventListener('change', reiniciar)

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
