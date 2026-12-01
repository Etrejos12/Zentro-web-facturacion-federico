// Página de clientes: ventanas "Nuevo cliente" / "Nueva mascota" y lectura desde Supabase.
import { supabase } from './supabase.js'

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

    const modalCliente = document.getElementById('modalCliente')
    const formCliente = document.getElementById('formCliente')
    const errorCliente = document.getElementById('errorCliente')

    const modalMascota = document.getElementById('modalMascota')
    const formMascota = document.getElementById('formMascota')
    const errorMascota = document.getElementById('errorMascota')
    const selectCliente = document.getElementById('mascotaCliente')

    // ---------- 2. Utilidades ----------

    // Convierte caracteres especiales (<, >, &, ") en texto inofensivo.
    // Imprescindible antes de meter texto escrito por una persona dentro de innerHTML.
    const escapar = (texto) =>
        String(texto ?? '').replace(/[&<>"']/g, (c) =>
            ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

    // "Carlos Restrepo" -> "CR"
    const iniciales = (nombre) =>
        nombre.trim().split(/\s+/).slice(0, 2).map((p) => p[0].toUpperCase()).join('')

    const fechaCorta = (iso) =>
        new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })

    // Lee un formulario como objeto { nombre: '...', documento: '...' } y
    // convierte los campos vacíos en null (la base guarda "sin dato", no un texto vacío).
    function leerFormulario(form) {
        const datos = Object.fromEntries(new FormData(form))
        for (const clave in datos) {
            const valor = String(datos[clave]).trim()
            datos[clave] = valor === '' ? null : valor
        }
        return datos
    }

    function mostrarError(caja, mensaje) {
        caja.textContent = mensaje
        caja.hidden = false
    }

    // ---------- 3. Leer clientes de la base ----------
    // Cada cliente queda como { documento, nombre_completo, telefono, email, direccion, created_at, mascotas }
    // donde "mascotas" es un número que calculamos aquí.
    let clientes = []

    async function cargarClientes() {
        // Las dos consultas son independientes: se lanzan a la vez y se espera a que terminen ambas
        const [resClientes, resMascotas] = await Promise.all([
            supabase
                .from('clientes')
                .select('documento, nombre_completo, telefono, email, direccion, created_at')
                .order('nombre_completo', { ascending: true }),
            supabase.from('mascotas').select('documento_cliente')
        ])

        if (resClientes.error || resMascotas.error) {
            console.error(resClientes.error || resMascotas.error)
            resumenLista.textContent = 'No se pudieron cargar los clientes.'
            return
        }

        // Una mascota pertenece a un cliente cuando documento_cliente == documento del cliente.
        // Se cuenta cuántas mascotas hay por documento: { '123': 2, '456': 1 }
        const conteo = {}
        for (const m of resMascotas.data) {
            conteo[m.documento_cliente] = (conteo[m.documento_cliente] ?? 0) + 1
        }

        clientes = resClientes.data.map((c) => ({ ...c, mascotas: conteo[c.documento] ?? 0 }))
        pintarTabla()
        llenarSelectClientes()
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
                <td><span class="chip-mascotas"><i data-lucide="paw-print" class="icono"></i>${c.mascotas}</span></td>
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

    // El "dueño" de una mascota se elige por su documento (así lo enlaza tu tabla)
    function llenarSelectClientes(seleccionarDocumento = '') {
        selectCliente.innerHTML =
            '<option value="">Selecciona un cliente…</option>' +
            clientes.map((c) =>
                `<option value="${escapar(c.documento)}">${escapar(c.nombre_completo ?? '')} (${escapar(c.documento)})</option>`
            ).join('')
        selectCliente.value = seleccionarDocumento
    }

    // ---------- 4. Abrir y cerrar las ventanas ----------
    document.getElementById('btnNuevoCliente').addEventListener('click', () => modalCliente.showModal())

    document.getElementById('btnNuevaMascota').addEventListener('click', () => {
        llenarSelectClientes()
        modalMascota.showModal()
    })

    for (const modal of [modalCliente, modalMascota]) {
        // Botones con data-cerrar (la X y "Cancelar")
        modal.querySelectorAll('[data-cerrar]').forEach((b) => b.addEventListener('click', () => modal.close()))

        // Clic fuera de la ventana (sobre el fondo oscuro) también cierra
        modal.addEventListener('click', (e) => {
            if (e.target === modal) modal.close()
        })

        // Se dispara siempre que la ventana se cierra (X, Esc, clic fuera o modal.close()): se limpia
        modal.addEventListener('close', () => {
            modal.querySelector('form').reset()
            modal.querySelector('.form-error').hidden = true
        })
    }

    // La fecha de nacimiento no puede ser futura
    document.getElementById('mascotaNacimiento').max = new Date().toISOString().slice(0, 10)

    // ---------- 5. Guardar cliente ----------
    formCliente.addEventListener('submit', async (e) => {
        e.preventDefault()
        errorCliente.hidden = true

        // e.submitter = el botón que se pulsó (hay dos botones de guardar)
        const boton = e.submitter
        const agregarMascota = boton.dataset.siguiente === 'mascota'
        boton.disabled = true

        const f = leerFormulario(formCliente)

        if (!f.documento || !f.nombre) {
            boton.disabled = false
            mostrarError(errorCliente, 'El documento y el nombre son obligatorios.')
            return
        }

        // Izquierda: columna de TU tabla. Derecha: campo del formulario (su atributo name).
        const { error } = await supabase.from('clientes').insert({
            documento: f.documento,
            nombre_completo: f.nombre,
            telefono: f.telefono,
            email: f.correo,
            direccion: f.direccion
        })

        boton.disabled = false

        if (error) {
            console.error(error)
            mostrarError(
                errorCliente,
                error.code === '23505'
                    ? 'Ya existe un cliente con ese documento.'
                    : 'No se pudo guardar el cliente. Intenta de nuevo.'
            )
            return
        }

        modalCliente.close()
        await cargarClientes()

        if (agregarMascota) {
            llenarSelectClientes(f.documento)   // deja al cliente recién creado ya elegido
            modalMascota.showModal()
        }
    })

    // ---------- 6. Guardar mascota ----------
    formMascota.addEventListener('submit', async (e) => {
        e.preventDefault()
        errorMascota.hidden = true

        const boton = e.submitter
        boton.disabled = true

        const f = leerFormulario(formMascota)

        // Dos columnas de tu tabla llevan espacio en el nombre: se escriben entre comillas
        const { error } = await supabase.from('mascotas').insert({
            documento_cliente: f.cliente,
            'nombre paciente': f.nombre,
            'fecha nacimiento': f.fecha_nacimiento,
            especie: f.especie,
            raza: f.raza,
            sexo: f.sexo,
            microchip: f.microchip
        })

        boton.disabled = false

        if (error) {
            console.error(error)
            mostrarError(errorMascota, 'No se pudo guardar la mascota. Intenta de nuevo.')
            return
        }

        modalMascota.close()
        await cargarClientes()   // vuelve a contar las mascotas de cada cliente
    })

    // ---------- 7. Arranque ----------
    cargarClientes()
}
