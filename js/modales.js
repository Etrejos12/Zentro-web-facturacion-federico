// Ventanas emergentes "Nuevo cliente" y "Nuevo ejemplar", compartidas por varias páginas.
// Cada página debe tener en su HTML las dos etiquetas <dialog> (#modalCliente y #modalMascota).
//
// Uso:  const { abrirCliente, abrirEjemplar } = iniciarModales({ alGuardar: funcionQueRefrescaLaPagina })
//   abrirCliente()               -> ventana vacía para crear
//   abrirCliente(cliente)        -> la misma ventana con los datos de ese cliente, para editarlo
//   abrirEjemplar(documento)     -> crear (con el dueño ya elegido, si se pasa)
//   abrirEjemplar(doc, ejemplar) -> editar ese ejemplar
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

    // Si estas variables tienen valor, el formulario está en modo "editar"; si son null, en modo "crear"
    let clienteEditando = null     // documento del cliente que se edita
    let ejemplarEditando = null    // id del ejemplar que se edita

    // Cambia el texto del título sin tocar su icono (el texto es el último nodo del <h2>)
    const ponerTitulo = (id, texto) => { document.getElementById(id).lastChild.textContent = texto }

    // ---------- Abrir ----------
    function abrirCliente(cliente = null) {
        clienteEditando = cliente?.documento ?? null

        if (cliente) {
            formCliente.nombre.value = cliente.nombre_completo ?? ''
            formCliente.documento.value = cliente.documento
            formCliente.telefono.value = cliente.telefono ?? ''
            formCliente.correo.value = cliente.email ?? ''

            // El documento enlaza al cliente con sus ejemplares y facturas: no se cambia al editar.
            // readOnly = se ve y se envía con el formulario, pero no se puede escribir.
            formCliente.documento.readOnly = true
            ponerTitulo('tituloCliente', 'Editar cliente')
            // "Guardar y agregar ejemplar" solo tiene sentido al crear
            modalCliente.querySelector('[data-siguiente]').hidden = true
        }
        modalCliente.showModal()
    }

    // El "dueño" del ejemplar se elige por su documento (así lo enlaza tu tabla).
    // La lista se pide a la base cada vez que se abre, para que incluya los clientes recién creados.
    async function abrirEjemplar(seleccionarDocumento = '', ejemplar = null) {
        ejemplarEditando = ejemplar?.id ?? null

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

        if (ejemplar) {
            formMascota.nombre.value = ejemplar['nombre paciente'] ?? ''
            formMascota.fecha_nacimiento.value = ejemplar['fecha nacimiento'] ?? ''
            // Cambiar de dueño dejaría las facturas viejas apuntando a otro cliente: el dueño queda fijo.
            // disabled = el campo se ve gris y no se puede cambiar.
            selectCliente.disabled = true
            ponerTitulo('tituloMascota', 'Editar ejemplar')
        }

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

            // Vuelve al modo "crear" para la próxima vez que se abra
            if (modal === modalCliente) {
                clienteEditando = null
                formCliente.documento.readOnly = false
                ponerTitulo('tituloCliente', 'Nuevo cliente')
                modalCliente.querySelector('[data-siguiente]').hidden = false
            } else {
                ejemplarEditando = null
                selectCliente.disabled = false
                ponerTitulo('tituloMascota', 'Nuevo ejemplar')
            }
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
        const datos = { nombre_completo: f.nombre, telefono: f.telefono, email: f.correo }

        const { error } = clienteEditando
            // Editar: update() cambia solo la fila cuyo documento coincide (el documento no se modifica)
            ? await supabase.from('clientes').update(datos).eq('documento', clienteEditando)
            : await supabase.from('clientes').insert({ documento: f.documento, ...datos })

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
        const datos = { 'nombre paciente': f.nombre, 'fecha nacimiento': f.fecha_nacimiento }

        const { error } = ejemplarEditando
            ? await supabase.from('mascotas').update(datos).eq('id', ejemplarEditando)
            : await supabase.from('mascotas').insert({ documento_cliente: f.cliente, ...datos })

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
