// Editor de encuadre de una foto: se arrastra con el mouse (o el dedo) y se acerca/aleja con la rueda,
// el control de zoom o el gesto de pellizcar. Lo que se ve dentro del recuadro es lo que sale en la factura.
//
// Uso:  const resultado = await editarFoto(foto)   // foto = { src, zoom, ox, oy }
//       resultado = { zoom, ox, oy, vista } si se aplicó, o null si se canceló.
//       "vista" es la foto ya recortada (un JPEG de 1200x900) lista para ponerse en la hoja.

// Medidas del recuadro final (4:3, igual que los recuadros de la hoja) y su color de relleno
const SALIDA = { ancho: 1200, alto: 900 }
const COLOR_FONDO = '#f1f4ee'
const ZOOM_MIN = 1      // 1 = la foto entera cabe dentro del recuadro
const ZOOM_MAX = 5

const limitar = (valor, min, max) => Math.min(max, Math.max(min, valor))

// Calcula dónde queda la foto dentro de un recuadro de W x H.
//   zoom 1  -> la foto entera cabe (como "contain")
//   ox, oy  -> cuánto se movió, como fracción del ancho/alto del recuadro (así sirve a cualquier tamaño)
// Devuelve posición y tamaño en píxeles, y los desplazamientos ya corregidos para que no queden huecos.
function disposicion(zoom, ox, oy, W, H, anchoFoto, altoFoto) {
    const escala = Math.min(W / anchoFoto, H / altoFoto) * zoom
    const ancho = anchoFoto * escala
    const alto = altoFoto * escala

    // Solo se puede mover en la dirección donde la foto es más grande que el recuadro
    const maxX = Math.max(0, (ancho - W) / 2)
    const maxY = Math.max(0, (alto - H) / 2)
    const dx = limitar(ox * W, -maxX, maxX)
    const dy = limitar(oy * H, -maxY, maxY)

    return { x: (W - ancho) / 2 + dx, y: (H - alto) / 2 + dy, ancho, alto, ox: dx / W, oy: dy / H }
}

export async function editarFoto(foto) {
    const modal = document.getElementById('modalFoto')
    const marco = document.getElementById('editorMarco')
    const imagen = document.getElementById('editorImg')
    const deslizador = document.getElementById('editorZoom')
    const textoZoom = document.getElementById('editorZoomTexto')

    // Se espera a que la foto esté lista para conocer su tamaño real
    imagen.src = foto.src
    await imagen.decode()
    const anchoFoto = imagen.naturalWidth
    const altoFoto = imagen.naturalHeight

    // Estado de la edición (se parte de lo que ya tenía la foto)
    let zoom = foto.zoom ?? 1
    let ox = foto.ox ?? 0
    let oy = foto.oy ?? 0

    function dibujar() {
        const W = marco.clientWidth
        const H = marco.clientHeight
        const d = disposicion(zoom, ox, oy, W, H, anchoFoto, altoFoto)
        ox = d.ox   // se guardan los valores corregidos: si se intentó arrastrar de más, queda en el borde
        oy = d.oy
        Object.assign(imagen.style, { left: `${d.x}px`, top: `${d.y}px`, width: `${d.ancho}px`, height: `${d.alto}px` })
        deslizador.value = Math.round(zoom * 100)
        textoZoom.textContent = `${Math.round(zoom * 100)}%`
    }

    const cambiarZoom = (nuevo) => { zoom = limitar(nuevo, ZOOM_MIN, ZOOM_MAX); dibujar() }

    // ---------- Arrastrar y pellizcar ----------
    // Pointer Events unifican mouse, dedo y lápiz. Se guardan los punteros activos por su id.
    const punteros = new Map()
    let zoomInicial = 1
    let distanciaInicial = 0

    const distancia = () => {
        const [a, b] = [...punteros.values()]
        return Math.hypot(a.x - b.x, a.y - b.y)
    }

    function alPresionar(e) {
        marco.setPointerCapture(e.pointerId)    // sigue recibiendo el movimiento aunque el cursor salga del recuadro
        punteros.set(e.pointerId, { x: e.clientX, y: e.clientY })
        marco.classList.add('arrastrando')
        if (punteros.size === 2) { zoomInicial = zoom; distanciaInicial = distancia() }
    }

    function alMover(e) {
        const previo = punteros.get(e.pointerId)
        if (!previo) return

        if (punteros.size === 1) {
            // Un dedo/mouse: mover la foto
            ox += (e.clientX - previo.x) / marco.clientWidth
            oy += (e.clientY - previo.y) / marco.clientHeight
            punteros.set(e.pointerId, { x: e.clientX, y: e.clientY })
            dibujar()
        } else if (punteros.size === 2) {
            // Dos dedos: pellizcar = cambiar el zoom según cuánto se separan
            punteros.set(e.pointerId, { x: e.clientX, y: e.clientY })
            cambiarZoom(zoomInicial * (distancia() / distanciaInicial))
        }
    }

    function alSoltar(e) {
        punteros.delete(e.pointerId)
        if (punteros.size === 0) marco.classList.remove('arrastrando')
    }

    // { passive: false } permite usar preventDefault para que la rueda haga zoom y no desplace la página
    const alRueda = (e) => { e.preventDefault(); cambiarZoom(zoom * Math.exp(-e.deltaY * 0.0015)) }
    const alDeslizar = () => cambiarZoom(Number(deslizador.value) / 100)
    const menos = () => cambiarZoom(zoom - 0.25)
    const mas = () => cambiarZoom(zoom + 0.25)
    const restablecer = () => { zoom = 1; ox = 0; oy = 0; dibujar() }
    const alRedimensionar = () => dibujar()

    marco.addEventListener('pointerdown', alPresionar)
    marco.addEventListener('pointermove', alMover)
    marco.addEventListener('pointerup', alSoltar)
    marco.addEventListener('pointercancel', alSoltar)
    marco.addEventListener('wheel', alRueda, { passive: false })
    deslizador.addEventListener('input', alDeslizar)
    document.getElementById('editorMenos').addEventListener('click', menos)
    document.getElementById('editorMas').addEventListener('click', mas)
    document.getElementById('editorReset').addEventListener('click', restablecer)
    window.addEventListener('resize', alRedimensionar)

    modal.showModal()
    dibujar()   // se dibuja cuando la ventana ya es visible: antes el recuadro mide 0 px

    // Se espera a que el usuario cierre la ventana: "aplicar" la cierra con 'aplicar'; cualquier otra forma = cancelar
    const valorDeCierre = await new Promise((resolver) => {
        const alAplicar = () => modal.close('aplicar')
        const alCancelar = () => modal.close('cancelar')
        document.getElementById('editorGuardar').addEventListener('click', alAplicar, { once: true })
        document.getElementById('editorCancelar').addEventListener('click', alCancelar, { once: true })
        modal.addEventListener('close', () => {
            document.getElementById('editorGuardar').removeEventListener('click', alAplicar)
            document.getElementById('editorCancelar').removeEventListener('click', alCancelar)
            resolver(modal.returnValue)
        }, { once: true })
    })

    // Se quitan los detectores para que no se acumulen cada vez que se abre el editor
    marco.removeEventListener('pointerdown', alPresionar)
    marco.removeEventListener('pointermove', alMover)
    marco.removeEventListener('pointerup', alSoltar)
    marco.removeEventListener('pointercancel', alSoltar)
    marco.removeEventListener('wheel', alRueda)
    deslizador.removeEventListener('input', alDeslizar)
    document.getElementById('editorMenos').removeEventListener('click', menos)
    document.getElementById('editorMas').removeEventListener('click', mas)
    document.getElementById('editorReset').removeEventListener('click', restablecer)
    window.removeEventListener('resize', alRedimensionar)

    if (valorDeCierre !== 'aplicar') return null

    // ---------- "Hornear" el recorte ----------
    // Se dibuja la foto en un canvas de 1200x900 con la MISMA disposición que se ve en el editor
    // y se guarda como imagen nueva: así la hoja y el PDF muestran exactamente lo que se vio al editar.
    const lienzo = document.createElement('canvas')
    lienzo.width = SALIDA.ancho
    lienzo.height = SALIDA.alto
    const ctx = lienzo.getContext('2d')
    ctx.fillStyle = COLOR_FONDO
    ctx.fillRect(0, 0, SALIDA.ancho, SALIDA.alto)

    const d = disposicion(zoom, ox, oy, SALIDA.ancho, SALIDA.alto, anchoFoto, altoFoto)
    ctx.drawImage(imagen, d.x, d.y, d.ancho, d.alto)

    return { zoom, ox, oy, vista: lienzo.toDataURL('image/jpeg', 0.88) }
}
