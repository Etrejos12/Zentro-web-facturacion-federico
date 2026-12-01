// Ventana "Servicios": lista del catálogo, crear servicio nuevo y editar los existentes.
// La página debe tener en su HTML el <dialog id="modalServicios"> (ver dashboard_home.html).
//
// Uso:  const { abrirServicios } = iniciarServicios()
import { supabase } from './supabase.js'
import { escapar, leerFormulario, mostrarError } from './utilidades.js'

export function iniciarServicios() {
    const modal = document.getElementById('modalServicios')
    const titulo = document.getElementById('textoTituloServicios')
    const vistaLista = document.getElementById('vistaListaServicios')
    const listaUl = document.getElementById('listaServicios')
    const buscar = document.getElementById('buscarServicio')
    const form = document.getElementById('formServicio')
    const error = document.getElementById('errorServicio')

    let servicios = []

    // Da formato de moneda colombiana: 60000 -> "$ 60.000"
    const pesos = new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        maximumFractionDigits: 0,
    })

    // ---------- Cambiar entre las dos vistas de la ventana ----------
    function mostrarVista(vista) {
        vistaLista.hidden = vista !== 'lista'
        form.hidden = vista !== 'formulario'
        titulo.textContent = vista === 'lista' ? 'Servicios' : titulo.textContent
    }

    // ---------- Leer y dibujar la lista ----------
    async function cargar() {
        const { data, error: errorCarga } = await supabase
            .from('catalogo_servicios')
            .select('id, nombre, descripcion, precio')
            .order('nombre', { ascending: true })

        if (errorCarga) {
            console.error(errorCarga)
            listaUl.innerHTML = '<li class="servicios-vacio">No se pudieron cargar los servicios.</li>'
            return
        }

        servicios = data
        pintar()
    }

    function pintar() {
        const texto = buscar.value.toLowerCase().trim()
        const visibles = servicios.filter((s) => s.nombre.toLowerCase().includes(texto))

        if (visibles.length === 0) {
            listaUl.innerHTML = servicios.length === 0
                ? '<li class="servicios-vacio">Aún no hay servicios. Usa “Nuevo servicio” para crear el primero.</li>'
                : '<li class="servicios-vacio">Ningún servicio coincide con la búsqueda.</li>'
            return
        }

        listaUl.innerHTML = visibles.map((s) => `
            <li class="servicio-item">
                <div class="servicio-datos">
                    <span class="servicio-nombre">${escapar(s.nombre)}</span>
                    <span class="servicio-desc">${escapar(s.descripcion ?? 'Sin descripción')}</span>
                </div>
                <span class="servicio-precio">${s.precio === null ? '—' : pesos.format(s.precio)}</span>
                <button type="button" class="icon-btn" data-editar="${escapar(s.id)}" title="Editar" aria-label="Editar ${escapar(s.nombre)}">
                    <i data-lucide="pencil" class="icono"></i>
                </button>
            </li>`).join('')

        if (window.lucide) lucide.createIcons()
    }

    // ---------- Formulario: nuevo o editar ----------
    // Si recibe un servicio, el formulario se llena para editarlo; si no, queda vacío para crear uno.
    function abrirFormulario(servicio = null) {
        form.reset()
        error.hidden = true

        form.elements.id.value = servicio ? servicio.id : ''
        form.elements.nombre.value = servicio?.nombre ?? ''
        form.elements.precio.value = servicio?.precio ?? ''
        form.elements.descripcion.value = servicio?.descripcion ?? ''

        mostrarVista('formulario')
        titulo.textContent = servicio ? 'Editar servicio' : 'Nuevo servicio'
        form.elements.nombre.focus()
    }

    async function abrirServicios() {
        buscar.value = ''
        mostrarVista('lista')
        modal.showModal()
        await cargar()
    }

    // ---------- Eventos ----------
    document.getElementById('btnNuevoServicio').addEventListener('click', () => abrirFormulario())
    document.getElementById('btnVolverServicios').addEventListener('click', () => mostrarVista('lista'))
    buscar.addEventListener('input', pintar)

    // Un solo detector para todos los lápices de la lista (delegación de eventos)
    listaUl.addEventListener('click', (e) => {
        const boton = e.target.closest('[data-editar]')
        if (!boton) return
        abrirFormulario(servicios.find((s) => s.id === boton.dataset.editar))
    })

    modal.querySelectorAll('[data-cerrar]').forEach((b) => b.addEventListener('click', () => modal.close()))
    modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.close()
    })

    form.addEventListener('submit', async (e) => {
        e.preventDefault()
        error.hidden = true

        const f = leerFormulario(form)
        const precio = f.precio === null ? null : Number(f.precio)

        if (!f.nombre) {
            mostrarError(error, 'El nombre del servicio es obligatorio.')
            return
        }
        if (precio !== null && (Number.isNaN(precio) || precio < 0)) {
            mostrarError(error, 'El precio debe ser un número igual o mayor a 0.')
            return
        }

        const datos = { nombre: f.nombre, descripcion: f.descripcion, precio }
        const boton = e.submitter
        boton.disabled = true

        // Con id guardado en el campo oculto se EDITA ese servicio; sin id se CREA uno nuevo
        const respuesta = f.id
            ? await supabase.from('catalogo_servicios').update(datos).eq('id', f.id)
            : await supabase.from('catalogo_servicios').insert(datos)

        boton.disabled = false

        if (respuesta.error) {
            console.error(respuesta.error)
            mostrarError(error, 'No se pudo guardar el servicio. Intenta de nuevo.')
            return
        }

        mostrarVista('lista')
        await cargar()
    })

    return { abrirServicios }
}
