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

// Da formato de moneda colombiana: 60000 -> "$ 60.000"
const formatoPesos = new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
})
export const pesos = (valor) => formatoPesos.format(Number(valor) || 0)

// Fecha de hoy como texto AAAA-MM-DD (el formato de <input type="date">), en la hora local del navegador
export const hoyISO = () => new Date().toLocaleDateString('en-CA')

// Muestra una fecha como "23 nov 2026".
// Ojo: una fecha sola ("2026-11-23", columna tipo date) se arma con año, mes y día locales;
// si se pasara directo a new Date() se interpretaría como medianoche UTC y en Colombia saldría un día antes.
export function formatoFecha(valor) {
    if (!valor) return '—'
    const soloFecha = /^\d{4}-\d{2}-\d{2}$/.test(valor)
    const fecha = soloFecha
        ? new Date(...valor.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))))
        : new Date(valor)
    return fecha.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })
}
