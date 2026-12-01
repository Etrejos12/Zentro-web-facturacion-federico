// Funciones pequeñas que usan varias páginas.

// Convierte caracteres especiales (<, >, &, ") en texto inofensivo.
// Imprescindible antes de meter texto escrito por una persona dentro de innerHTML.
export const escapar = (texto) =>
    String(texto ?? '').replace(/[&<>"']/g, (c) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

// Lee un formulario como objeto { nombre: '...', documento: '...' } y
// convierte los campos vacíos en null (la base guarda "sin dato", no un texto vacío).
export function leerFormulario(form) {
    const datos = Object.fromEntries(new FormData(form))
    for (const clave in datos) {
        const valor = String(datos[clave]).trim()
        datos[clave] = valor === '' ? null : valor
    }
    return datos
}

export function mostrarError(caja, mensaje) {
    caja.textContent = mensaje
    caja.hidden = false
}
