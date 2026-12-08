// Ventana de confirmación con botones Cancelar / Aceptar.
// Uso:  if (await confirmar('¿Seguro?', 'Eliminar', true)) { ... }   (el tercer valor pinta el botón de rojo)
// La página debe tener el <dialog id="modalConfirmar"> (ver dashboard_facturacion.html).

export function confirmar(mensaje, textoBoton = 'Aceptar', peligro = false) {
    const modal = document.getElementById('modalConfirmar')

    document.getElementById('textoConfirmar').textContent = mensaje
    const botonSi = document.getElementById('btnConfirmarSi')
    botonSi.textContent = textoBoton
    botonSi.classList.toggle('btn-peligro', peligro)   // botón rojo para acciones que no se pueden deshacer

    modal.returnValue = ''       // "value" del botón pulsado; vacío si se cierra con Esc
    modal.showModal()

    // Devuelve una promesa que se resuelve cuando la ventana se cierra
    return new Promise((resolver) => {
        modal.addEventListener('close', () => resolver(modal.returnValue === 'si'), { once: true })
    })
}
