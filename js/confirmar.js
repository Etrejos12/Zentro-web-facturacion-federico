// Ventana de confirmación con botones Cancelar / Aceptar.
// Uso:  if (await confirmar('¿Seguro?')) { ... }
// La página debe tener el <dialog id="modalConfirmar"> (ver dashboard_facturacion.html).

export function confirmar(mensaje, textoBoton = 'Aceptar') {
    const modal = document.getElementById('modalConfirmar')

    document.getElementById('textoConfirmar').textContent = mensaje
    document.getElementById('btnConfirmarSi').textContent = textoBoton

    modal.returnValue = ''       // "value" del botón pulsado; vacío si se cierra con Esc
    modal.showModal()

    // Devuelve una promesa que se resuelve cuando la ventana se cierra
    return new Promise((resolver) => {
        modal.addEventListener('close', () => resolver(modal.returnValue === 'si'), { once: true })
    })
}
