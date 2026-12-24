// Página de Configuración: datos del profesional, cuentas de pago, numeración y cambio de clave.
// Todo se guarda en la fila única de la tabla configuracion_facturacion (columnas que ya existían).
import { supabase } from './supabase.js'
import { escapar, mostrarError } from './utilidades.js'
import { confirmar } from './confirmar.js'

const { data: { session } } = await supabase.auth.getSession()

if (!session) {
    window.location.replace('index.html')
} else {
    iniciar()
}

function iniciar() {
    const $ = (id) => document.getElementById(id)
    let config = null     // fila actual de la tabla (null si aún no existe)

    // ---------- Mensajes dentro de cada formulario ----------
    // Cada <form> tiene un <p data-error> y un <p data-ok>; se muestra uno y se oculta el otro.
    function avisar(form, tipo, texto) {
        const error = form.querySelector('[data-error]')
        const ok = form.querySelector('[data-ok]')
        error.hidden = true
        ok.hidden = true
        if (tipo === 'error') mostrarError(error, texto)
        if (tipo === 'ok') { ok.textContent = texto; ok.hidden = false }
    }

    // Deshabilita el botón de guardar mientras se espera a la base (evita doble clic)
    async function conBoton(form, trabajo) {
        const boton = form.querySelector('button[type="submit"]')
        boton.disabled = true
        try { await trabajo() } finally { boton.disabled = false }
    }

    // ---------- Guardar en la tabla ----------
    // Si la fila existe se actualiza con .eq('id', ...) (Supabase exige un WHERE en UPDATE); si no, se crea.
    async function guardar(cambios) {
        const consulta = config
            ? supabase.from('configuracion_facturacion').update(cambios).eq('id', config.id)
            : supabase.from('configuracion_facturacion').insert(cambios)
        const { data, error } = await consulta.select().single()
        if (error) throw error
        config = data
    }

    const textoONull = (v) => (v.trim() === '' ? null : v.trim())

    // ---------- 1. Datos del profesional ----------
    // La columna "identificacion" guarda un solo texto, p. ej. "C.C. 71.123.456 · T.P. 39635".
    // Aquí se separa en dos campos para editar y se vuelve a unir al guardar.
    const formEmisor = $('formEmisor')

    function separarIdentificacion(texto) {
        const partes = String(texto ?? '').split(/[·|;\n]+/).map((p) => p.trim()).filter(Boolean)
        const cedula = partes.find((p) => /^c\.?\s?c|^c[eé]dula|^nit/i.test(p))
        const tarjeta = partes.find((p) => /^t\.?\s?p/i.test(p))
        const limpiar = (p, patron) => (p ? p.replace(patron, '').trim() : '')
        return {
            cedula: limpiar(cedula, /^(c\.?\s?c\.?|c[eé]dula|nit)\s*:?\s*/i),
            tarjeta: limpiar(tarjeta, /^t\.?\s?p\.?\s*:?\s*/i),
        }
    }

    formEmisor.addEventListener('submit', (e) => {
        e.preventDefault()   // evita que el navegador recargue la página al enviar
        conBoton(formEmisor, async () => {
            const correo = $('cfgCorreo').value.trim()
            if (correo && !/^\S+@\S+\.\S+$/.test(correo)) {
                return avisar(formEmisor, 'error', 'El correo no parece válido.')
            }

            const cedula = $('cfgCedula').value.trim()
            const tarjeta = $('cfgTarjeta').value.trim()
            const identificacion = [cedula && `C.C. ${cedula}`, tarjeta && `T.P. ${tarjeta}`].filter(Boolean).join(' · ')

            try {
                await guardar({
                    nombre_comercial: textoONull($('cfgNombreComercial').value),
                    responsable: textoONull($('cfgResponsable').value),
                    identificacion: identificacion || null,
                    telefono: textoONull($('cfgTelefono').value),
                    correo: correo || null,
                })
                avisar(formEmisor, 'ok', 'Datos guardados. Ya salen así en las facturas.')
            } catch (err) {
                console.error(err)
                avisar(formEmisor, 'error', 'No se pudo guardar: ' + (err.message ?? 'error desconocido'))
            }
        })
    })

    // ---------- 2. Cuentas para transferir ----------
    // "pie_factura" es un texto. Cada cuenta es una línea:  Banco · Tipo · Número · Titular
    // Al cargar, las líneas con ese formato (4 partes) se vuelven filas editables;
    // cualquier otra línea se conserva en "Texto adicional" para no perderla.
    const formPagos = $('formPagos')
    const listaCuentas = $('listaCuentas')
    const SEPARADOR = ' · '

    function filaCuenta(c = {}) {
        const campo = (clave, etiqueta, ejemplo) => `
            <div class="campo">
                <label>${etiqueta}</label>
                <input type="text" data-campo="${clave}" value="${escapar(c[clave] ?? '')}" maxlength="60" placeholder="${ejemplo}">
            </div>`
        return `
            <div class="cuenta">
                ${campo('banco', 'Banco o billetera', 'Bancolombia / Nequi')}
                ${campo('tipo', 'Tipo', 'Ahorros')}
                ${campo('numero', 'Número', '123 456 789 00')}
                ${campo('titular', 'Titular', 'Federico Arango')}
                <button type="button" class="icon-btn" data-quitar-cuenta title="Quitar cuenta" aria-label="Quitar cuenta">
                    <i data-lucide="trash-2" class="icono"></i>
                </button>
            </div>`
    }

    function cuentasEnPantalla() {
        return [...listaCuentas.querySelectorAll('.cuenta')].map((fila) => {
            const v = (clave) => fila.querySelector(`[data-campo="${clave}"]`).value.trim()
            return { banco: v('banco'), tipo: v('tipo'), numero: v('numero'), titular: v('titular') }
        })
    }

    // Une las cuentas y el texto adicional en el texto final que se guarda y se muestra
    function componerPie() {
        const lineasCuentas = cuentasEnPantalla()
            .filter((c) => c.banco || c.numero)                          // se ignoran filas vacías
            .map((c) => [c.banco, c.tipo, c.numero, c.titular].filter(Boolean).join(SEPARADOR))
        const notas = $('cfgNotasPago').value.trim()
        return [notas, ...lineasCuentas].filter(Boolean).join('\n')
    }

    function actualizarCuentas() {
        $('sinCuentas').hidden = listaCuentas.children.length > 0
        $('previaPagos').textContent = componerPie()
    }

    function cargarPie(texto) {
        const cuentas = []
        const otras = []
        for (const linea of String(texto ?? '').split('\n').map((l) => l.trim()).filter(Boolean)) {
            const partes = linea.split(SEPARADOR.trim()).map((p) => p.trim())
            if (partes.length === 4) cuentas.push({ banco: partes[0], tipo: partes[1], numero: partes[2], titular: partes[3] })
            else otras.push(linea)
        }
        listaCuentas.innerHTML = cuentas.map(filaCuenta).join('')
        $('cfgNotasPago').value = otras.join('\n')
        actualizarCuentas()
        window.lucide?.createIcons()
    }

    $('btnAgregarCuenta').addEventListener('click', () => {
        listaCuentas.insertAdjacentHTML('beforeend', filaCuenta())
        window.lucide?.createIcons()
        actualizarCuentas()
        listaCuentas.lastElementChild.querySelector('input').focus()
    })

    // Delegación de eventos: un solo oyente atiende a todas las filas, incluso las que se crean después
    listaCuentas.addEventListener('click', (e) => {
        const quitar = e.target.closest('[data-quitar-cuenta]')
        if (!quitar) return
        quitar.closest('.cuenta').remove()
        actualizarCuentas()
    })
    formPagos.addEventListener('input', actualizarCuentas)   // la vista previa se actualiza al escribir

    formPagos.addEventListener('submit', (e) => {
        e.preventDefault()
        conBoton(formPagos, async () => {
            // Los separadores " · " dentro de un campo romperían la lectura posterior
            if (cuentasEnPantalla().some((c) => Object.values(c).some((v) => v.includes('·')))) {
                return avisar(formPagos, 'error', 'No uses el símbolo “·” dentro de los datos de una cuenta.')
            }
            try {
                await guardar({ pie_factura: componerPie() || null })
                avisar(formPagos, 'ok', 'Cuentas guardadas. Ya salen en las facturas.')
            } catch (err) {
                console.error(err)
                avisar(formPagos, 'error', 'No se pudo guardar: ' + (err.message ?? 'error desconocido'))
            }
        })
    })

    // ---------- 3. Numeración ----------
    const formNumeracion = $('formNumeracion')

    function ejemploNumero() {
        const prefijo = $('cfgPrefijo').value.trim()
        const n = Math.max(1, Math.floor(Number($('cfgConsecutivo').value) || 1))
        // El número se rellena con ceros hasta 4 cifras, igual que hace la base: FV-0007
        $('ejemploNumero').textContent = `La próxima factura será: ${prefijo}${prefijo ? '-' : ''}${String(n).padStart(4, '0')}`
    }
    formNumeracion.addEventListener('input', ejemploNumero)

    formNumeracion.addEventListener('submit', (e) => {
        e.preventDefault()
        conBoton(formNumeracion, async () => {
            const prefijo = $('cfgPrefijo').value.trim()
            const consecutivo = Number($('cfgConsecutivo').value)

            if (!prefijo) return avisar(formNumeracion, 'error', 'Escribe un prefijo (por ejemplo FV).')
            if (!Number.isInteger(consecutivo) || consecutivo < 1) {
                return avisar(formNumeracion, 'error', 'El próximo número debe ser un entero desde 1.')
            }

            // Cambiar el consecutivo puede repetir números ya usados: se pide confirmación
            const cambioConsecutivo = config && Number(config.consecutivo_actual) !== consecutivo
            if (cambioConsecutivo) {
                const seguro = await confirmar(
                    `El próximo número pasará de ${config.consecutivo_actual} a ${consecutivo}. ` +
                    'Si ya existen facturas con ese número, habrá números repetidos. ¿Continuar?',
                    'Sí, cambiar', true)
                if (!seguro) return
            }

            try {
                await guardar({ prefijo, consecutivo_actual: consecutivo })
                avisar(formNumeracion, 'ok', 'Numeración guardada.')
            } catch (err) {
                console.error(err)
                avisar(formNumeracion, 'error', 'No se pudo guardar: ' + (err.message ?? 'error desconocido'))
            }
        })
    })

    // ---------- 4. Cambiar la clave ----------
    const formClave = $('formClave')
    $('cuentaCorreo').textContent = session.user.email ?? '—'

    formClave.addEventListener('submit', (e) => {
        e.preventDefault()
        conBoton(formClave, async () => {
            const actual = $('claveActual').value
            const nueva = $('claveNueva').value
            const repetida = $('claveRepetida').value

            if (!actual || !nueva || !repetida) return avisar(formClave, 'error', 'Completa los tres campos.')
            if (nueva.length < 8) return avisar(formClave, 'error', 'La clave nueva debe tener al menos 8 caracteres.')
            if (nueva !== repetida) return avisar(formClave, 'error', 'La clave nueva y su repetición no coinciden.')
            if (nueva === actual) return avisar(formClave, 'error', 'La clave nueva debe ser diferente a la actual.')

            // Primero se comprueba la clave actual iniciando sesión de nuevo con ella:
            // así nadie que encuentre la sesión abierta puede cambiarla.
            const { error: errorActual } = await supabase.auth.signInWithPassword({
                email: session.user.email, password: actual,
            })
            if (errorActual) return avisar(formClave, 'error', 'La clave actual no es correcta.')

            const { error } = await supabase.auth.updateUser({ password: nueva })
            if (error) {
                console.error(error)
                return avisar(formClave, 'error', 'No se pudo cambiar la clave: ' + error.message)
            }

            formClave.reset()
            avisar(formClave, 'ok', 'Clave cambiada. Úsala la próxima vez que inicies sesión.')
        })
    })

    // ---------- Cargar la configuración actual ----------
    async function cargar() {
        const { data, error } = await supabase.from('configuracion_facturacion').select('*').order('id').limit(1).maybeSingle()
        if (error) {
            console.error(error)
            avisar(formEmisor, 'error', 'No se pudo leer la configuración: ' + error.message)
            return
        }
        config = data     // puede ser null: al guardar se creará la fila

        const c = config ?? {}
        $('cfgNombreComercial').value = c.nombre_comercial ?? ''
        $('cfgResponsable').value = c.responsable ?? ''
        const { cedula, tarjeta } = separarIdentificacion(c.identificacion)
        $('cfgCedula').value = cedula
        $('cfgTarjeta').value = tarjeta
        $('cfgTelefono').value = c.telefono ?? ''
        $('cfgCorreo').value = c.correo ?? ''
        $('cfgPrefijo').value = c.prefijo ?? ''
        $('cfgConsecutivo').value = c.consecutivo_actual ?? 1
        cargarPie(c.pie_factura)
        ejemploNumero()
    }

    cargar()
}
