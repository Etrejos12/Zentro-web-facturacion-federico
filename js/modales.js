// Ventanas emergentes "Nuevo cliente" y "Nuevo ejemplar", compartidas por varias páginas.
// Cada página debe tener en su HTML las dos etiquetas <dialog> (#modalCliente y #modalMascota).
//
// Uso:  const { abrirCliente, abrirEjemplar } = iniciarModales({ alGuardar: funcionQueRefrescaLaPagina })
import { supabase } from './supabase.js'
import { escapar, leerFormulario, mostrarError } from './utilidades.js'

export function iniciarModales({ alGuardar = () => {} } = {}) {
    const modalCliente = document.getElementById('modalCliente')
    const formCliente = document.getElementById('formCliente')
    const errorCliente = document.getElementById('errorCliente')

    const modalMascota = document.getElementById('modalMascota')   // es la ventana del "ejemplar"
    const formMascota = document.getElementById('formMascota')
    const errorMascota = document.getElementById('errorMascota')
    const selectCliente = document.getElementById('mascotaCliente')

    // ---------- Abrir ----------
    function abrirCliente() {
        modalCliente.showModal()
    }

    // El "dueño" del ejemplar se elige por su documento (así lo enlaza tu tabla).
    // La lista se pide a la base cada vez que se abre, para que incluya los clientes recién creados.
    async function abrirEjemplar(seleccionarDocumento = '') {
        const { data, error } = await supabase
            .from('clientes')
            .select('documento, nombre_completo')
            .order('nombre_completo', { ascending: true })

        if (error) console.error(error)

        selectCliente.innerHTML =
            '<option value="">Selecciona un cliente…</option>' +
            (data ?? []).map((c) =>
                `<option value="${escapar(c.documento)}">${escapar(c.nombre_completo ?? '')} (${escapar(c.documento)})</option>`
            ).join('')
        selectCliente.value = seleccionarDocumento

        modalMascota.showModal()
    }

    // ---------- Cerrar ----------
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

    // ---------- Guardar cliente ----------
    formCliente.addEventListener('submit', async (e) => {
        e.preventDefault()
        errorCliente.hidden = true

        // e.submitter = el botón que se pulsó (hay dos botones de guardar)
        const boton = e.submitter
        const agregarEjemplar = boton.dataset.siguiente === 'mascota'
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
        await alGuardar()

        if (agregarEjemplar) {
            await abrirEjemplar(f.documento)   // deja al cliente recién creado ya elegido
        }
    })

    // ---------- Guardar ejemplar ----------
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
        })

        boton.disabled = false

        if (error) {
            console.error(error)
            mostrarError(errorMascota, 'No se pudo guardar el ejemplar. Intenta de nuevo.')
            return
        }

        modalMascota.close()
        await alGuardar()
    })

    return { abrirCliente, abrirEjemplar }
}
