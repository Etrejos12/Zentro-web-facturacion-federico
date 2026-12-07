// Menú lateral: el sombreado de la sección activa se DESLIZA desde la sección anterior
// en lugar de aparecer de golpe en su nuevo lugar.
//
// Cada sección es una página distinta, así que al navegar el navegador carga una página nueva.
// Truco: antes de irnos guardamos dónde estaba el sombreado (sessionStorage) y la página nueva
// lo dibuja primero ahí y enseguida lo mueve a su sitio con una transición CSS.
//
// IMPORTANTE (rendimiento): este archivo es un script normal, no un módulo, y se carga justo
// DESPUÉS de </nav>. Así se ejecuta antes del primer pintado de la página y la animación arranca
// de inmediato, sin esperar a Lucide, a Supabase ni a los módulos (que son lo que hacía que se viera "lagueada").
(() => {
    const nav = document.querySelector('.sidebar nav')
    const activo = nav?.querySelector('a.active')
    if (!nav || !activo) return

    const CLAVE = 'zentro-menu-posicion'

    // El sombreado es un elemento propio (no el fondo del enlace) para poder moverlo
    const indicador = document.createElement('span')
    indicador.className = 'nav-indicador'
    indicador.setAttribute('aria-hidden', 'true')   // es solo decoración: los lectores de pantalla lo ignoran
    nav.prepend(indicador)
    nav.classList.add('con-indicador')

    // offsetTop = distancia desde el borde superior del <nav> (que tiene position: relative)
    const medir = () => ({ top: activo.offsetTop, alto: activo.offsetHeight })

    const colocar = ({ top, alto }) => {
        indicador.style.height = `${alto}px`
        indicador.style.transform = `translateY(${top}px)`
    }

    // Coloca sin animar: apaga la transición, mueve, obliga a dibujar y vuelve a encenderla
    const colocarSinAnimar = (pos) => {
        indicador.style.transition = 'none'
        colocar(pos)
        indicador.getBoundingClientRect()
        indicador.style.transition = ''
    }

    const guardar = (pos) => {
        try { sessionStorage.setItem(CLAVE, JSON.stringify(pos)) } catch { /* modo privado: se ignora */ }
    }

    let anterior = null
    try { anterior = JSON.parse(sessionStorage.getItem(CLAVE)) } catch { /* sin dato guardado */ }

    const destino = medir()
    const sinMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (anterior && !sinMovimiento && anterior.top !== destino.top) {
        // 1) Sin transición, se coloca donde estaba en la página anterior
        colocarSinAnimar(anterior)

        // 2) En el siguiente cuadro se manda al lugar de esta página: ahí se ve el deslizamiento
        requestAnimationFrame(() => colocar(destino))
    } else {
        colocarSinAnimar(destino)
    }

    guardar(destino)

    // Si cambia el tamaño de la ventana, el menú puede cambiar de medidas: se recoloca sin animar
    window.addEventListener('resize', () => {
        const pos = medir()
        colocarSinAnimar(pos)
        guardar(pos)
    })
})()
