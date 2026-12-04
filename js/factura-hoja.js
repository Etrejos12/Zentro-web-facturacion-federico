// Pestaña "Vista previa": muestra una factura generada con sus datos reales, permite adjuntar
// fotos (solo en el navegador, nunca se suben) y descargar el PDF.
import { supabase } from './supabase.js'
import { escapar, pesos, formatoFecha } from './utilidades.js'

const MAX_FOTOS = 12
const LADO_MAXIMO = 1280   // las fotos se reducen a 1280 px por el lado más largo para que el PDF no pese

export function iniciarHoja() {
    const $ = (id) => document.getElementById(id)

    const hojaVacia = $('hojaVacia')
    const hojaScroll = $('hojaScroll')
    const btnPdf = $('btnPdf')
    const btnAdjuntar = $('btnAdjuntar')
    const fotosInput = $('fotosInput')
    const fotosAdmin = $('fotosAdmin')
    const aviso = $('avisoVista')
    const avisoOriginal = aviso.textContent

    let numeroActual = ''
    let fotos = []   // [{ src: 'data:image/jpeg;base64,...', leyenda: '' }]

    // ---------- Rellenar los campos de la hoja ----------
    // Cada elemento con data-campo="cliente.nombre" recibe el valor; si no hay dato se muestra "—"
    function poner(campo, valor) {
        const texto = valor === null || valor === undefined || String(valor).trim() === '' ? '—' : String(valor)
        document.querySelectorAll(`#facturaHoja [data-campo="${campo}"]`).forEach((el) => {
            el.textContent = texto
        })
    }

    // Igual, pero si no hay dato se OCULTA todo el renglón (teléfono, correo, tarjeta profesional…)
    function ponerOcultando(campo, valor) {
        const hay = valor !== null && valor !== undefined && String(valor).trim() !== ''
        document.querySelectorAll(`#facturaHoja [data-campo="${campo}"]`).forEach((el) => {
            el.textContent = hay ? String(valor) : ''
            const renglon = el.closest('p') ?? el
            renglon.hidden = !hay
        })
    }

    // Edad a partir de la fecha de nacimiento: "5 años" o "8 meses"
    function calcularEdad(nacimiento) {
        if (!nacimiento) return null
        const [a, m, d] = nacimiento.split('-').map(Number)
        const hoy = new Date()
        let meses = (hoy.getFullYear() - a) * 12 + (hoy.getMonth() + 1 - m)
        if (hoy.getDate() < d) meses--
        if (meses < 0) return null
        if (meses < 12) return `${meses} ${meses === 1 ? 'mes' : 'meses'}`
        const anios = Math.floor(meses / 12)
        return `${anios} ${anios === 1 ? 'año' : 'años'}`
    }

    // ---------- Cargar una factura ----------
    async function mostrar(id) {
        const [rFactura, rDetalle, rConfig] = await Promise.all([
            supabase.from('facturas').select('*').eq('id', id).single(),
            supabase.from('detalle_facturas').select('*').eq('factura_id', id).order('fecha_servicio', { ascending: true }),
            supabase.from('configuracion_facturacion').select('*').limit(1).maybeSingle(),
        ])

        if (rFactura.error || rDetalle.error || rConfig.error) {
            console.error(rFactura.error || rDetalle.error || rConfig.error)
            aviso.textContent = 'No se pudo cargar la factura. Intenta de nuevo.'
            return
        }

        const f = rFactura.data
        const config = rConfig.data ?? {}

        // El cliente y los ejemplares dependen de la factura, así que se piden después.
        // Ejemplares = los distintos mascota_id de las líneas (o el de la cabecera en facturas viejas)
        const idsEjemplares = [...new Set(rDetalle.data.map((d) => d.mascota_id ?? f.mascota_id).filter(Boolean))]
        const [rCliente, rEjemplares] = await Promise.all([
            supabase.from('clientes').select('*').eq('documento', f.documento_cliente).maybeSingle(),
            idsEjemplares.length
                ? supabase.from('mascotas').select('*').in('id', idsEjemplares)
                : Promise.resolve({ data: [] }),
        ])
        const cliente = rCliente.data ?? {}
        const ejemplares = rEjemplares.data ?? []
        const nombreDe = Object.fromEntries(ejemplares.map((m) => [String(m.id), m['nombre paciente']]))

        // Emisor (veterinario)
        poner('emisor.nombre', config.responsable ?? 'Federico Arango V.')
        const tarjeta = config.tarjeta_profesional
        ponerOcultando('emisor.tarjeta', tarjeta ? (/^t\.?p/i.test(tarjeta.trim()) ? tarjeta : `T.P. ${tarjeta}`) : '')
        ponerOcultando('emisor.telefono', config.telefono)
        ponerOcultando('emisor.correo', config.correo)
        ponerOcultando('emisor.pie', config.pie_factura)
        if (config.logo_url) $('hojaLogo').src = config.logo_url

        // Encabezado de la factura
        numeroActual = f.numero_factura ?? ''
        poner('factura.numero', `N.° ${numeroActual}`)
        poner('factura.fecha', formatoFecha(f.fecha_emision))
        poner('factura.forma_pago', f.forma_pago)

        // Cliente y ejemplar (lo que no exista en tu tabla se muestra "—")
        poner('cliente.nombre', cliente.nombre_completo)
        poner('cliente.documento', cliente.documento ?? f.documento_cliente)
        poner('cliente.telefono', cliente.telefono)
        poner('cliente.direccion', cliente.direccion)
        poner('cliente.correo', cliente.email)

        // Un renglón por ejemplar: "Sueño Millonario" y debajo "Equino · Criollo · Macho · 5 años"
        $('hojaEjemplares').innerHTML = ejemplares.map((m) => {
            const detalle = [m.especie, m.raza, m.sexo, calcularEdad(m['fecha nacimiento'])].filter(Boolean).join(' · ')
            return `<li><strong>${escapar(m['nombre paciente'])}</strong>${detalle ? `<span>${escapar(detalle)}</span>` : ''}</li>`
        }).join('') || '<li><strong>—</strong></li>'

        // Servicios y totales
        $('hojaLineas').innerHTML = rDetalle.data.map((d) => `
            <tr>
                <td>${formatoFecha(d.fecha_servicio)}</td>
                <td>${escapar(nombreDe[String(d.mascota_id ?? f.mascota_id)] ?? '—')}</td>
                <td>${escapar(d.descripcion)}</td>
                <td class="fv-centro">${Number(d.cantidad)}</td>
                <td class="fv-num">${pesos(d.precio_unitario)}</td>
                <td class="fv-num">${pesos(d.total)}</td>
            </tr>`).join('')

        poner('factura.subtotal', pesos(f.subtotal))
        poner('factura.descuento', pesos(f.descuento))
        poner('factura.total', pesos(f.total))

        // Pago: los datos del banco solo se muestran si se paga por transferencia
        poner('pago.metodo', f.forma_pago)
        poner('pago.banco', config.banco)
        poner('pago.tipo', config.tipo_cuenta)
        poner('pago.numero', config.numero_cuenta)
        poner('pago.titular', config.titular_cuenta)
        const esTransferencia = f.forma_pago === 'Transferencia'
        document.querySelectorAll('#facturaHoja [data-solo-transferencia]').forEach((el) => {
            el.hidden = !esTransferencia
        })

        // Una factura nueva empieza sin fotos
        fotos = []
        pintarFotos()

        hojaVacia.hidden = true
        hojaScroll.hidden = false
        btnPdf.disabled = false
        btnAdjuntar.disabled = false
        aviso.textContent = avisoOriginal
        if (window.lucide) lucide.createIcons()
    }

    // ---------- Fotos ----------
    // Reduce la foto con un <canvas> y la devuelve como texto "data:image/jpeg;base64,..."
    async function comprimir(archivo) {
        // imageOrientation: 'from-image' respeta la rotación que trae la foto del celular
        const imagen = await createImageBitmap(archivo, { imageOrientation: 'from-image' })
        const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.width, imagen.height))

        const lienzo = document.createElement('canvas')
        lienzo.width = Math.round(imagen.width * escala)
        lienzo.height = Math.round(imagen.height * escala)
        lienzo.getContext('2d').drawImage(imagen, 0, 0, lienzo.width, lienzo.height)
        imagen.close()

        return lienzo.toDataURL('image/jpeg', 0.8)   // 0.8 = calidad del JPEG (de 0 a 1)
    }

    btnAdjuntar.addEventListener('click', () => fotosInput.click())

    fotosInput.addEventListener('change', async () => {
        let fallidas = 0

        for (const archivo of fotosInput.files) {
            if (fotos.length >= MAX_FOTOS) break
            try {
                fotos.push({ src: await comprimir(archivo), leyenda: '' })
            } catch (error) {
                console.error(error)
                fallidas++
            }
        }

        fotosInput.value = ''   // permite volver a elegir el mismo archivo
        pintarFotos()

        if (fotos.length >= MAX_FOTOS) aviso.textContent = `Máximo ${MAX_FOTOS} fotos por factura.`
        else if (fallidas) aviso.textContent = `${fallidas} archivo(s) no se pudieron leer como imagen.`
        else aviso.textContent = avisoOriginal
    })

    function pintarFotos() {
        // Lista para el veterinario: miniatura, leyenda y botón de quitar (no se imprime)
        fotosAdmin.innerHTML = fotos.map((foto, i) => `
            <li class="fv-foto-admin">
                <img src="${foto.src}" alt="Foto ${i + 1}">
                <input type="text" value="${escapar(foto.leyenda)}" maxlength="80" data-leyenda="${i}"
                       placeholder="Descripción de la foto (opcional)" aria-label="Descripción de la foto ${i + 1}">
                <button type="button" class="icon-btn" data-quitar-foto="${i}" title="Quitar foto" aria-label="Quitar foto ${i + 1}">
                    <i data-lucide="trash-2" class="icono"></i>
                </button>
            </li>`).join('')

        // Lo que aparece en la hoja
        $('hojaFotos').innerHTML = fotos.map((foto, i) => `
            <figure class="fv-foto">
                <img class="fv-foto-img" src="${foto.src}" alt="Foto ${i + 1} del registro fotográfico">
                <figcaption data-pie-foto="${i}">${escapar(foto.leyenda)}</figcaption>
            </figure>`).join('')

        $('bloqueFotos').hidden = fotos.length === 0
        if (window.lucide) lucide.createIcons()
    }

    // Al escribir la descripción, se actualiza el pie de la foto en la hoja sin volver a dibujar todo
    fotosAdmin.addEventListener('input', (e) => {
        const caja = e.target.closest('[data-leyenda]')
        if (!caja) return
        const i = Number(caja.dataset.leyenda)
        fotos[i].leyenda = caja.value
        document.querySelector(`[data-pie-foto="${i}"]`).textContent = caja.value
    })

    fotosAdmin.addEventListener('click', (e) => {
        const boton = e.target.closest('[data-quitar-foto]')
        if (!boton) return
        fotos.splice(Number(boton.dataset.quitarFoto), 1)
        pintarFotos()
    })

    // ---------- PDF ----------
    // El navegador propone como nombre del archivo el título de la página: se cambia a FV-0251 solo durante la impresión
    btnPdf.addEventListener('click', () => {
        const tituloOriginal = document.title
        document.title = numeroActual || 'Factura'
        window.addEventListener('afterprint', () => (document.title = tituloOriginal), { once: true })
        window.print()
    })

    return { mostrar }
}
