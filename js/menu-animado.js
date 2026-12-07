// Menú lateral: el sombreado de la sección activa se DESLIZA desde la sección anterior
// en lugar de aparecer de golpe en su nuevo lugar.
//
// Cada sección es una página distinta, así que al navegar el navegador carga una página nueva.
// Truco: antes de irnos guardamos dónde estaba el sombreado (sessionStorage) y la página nueva
// lo dibuja primero ahí y enseguida lo mueve a su sitio con una transición CSS.

const nav = document.querySelector('.sidebar nav')
const activo = nav?.querySelector('a.active')

if (nav && activo) iniciar()

function iniciar() {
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

    const guardar = (pos) => {
        try { sessionStorage.setItem(CLAVE, JSON.stringify(pos)) } catch { /* modo privado: se ignora */ }
    }

    let anterior = null
    try { anterior = JSON.parse(sessionStorage.getItem(CLAVE)) } catch { /* sin dato guardado */ }

    const destino = medir()
    const sinMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (anterior && !sinMovimiento && anterior.top !== destino.top) {
        // 1) Sin transición, se coloca donde estaba en la página anterior
        indicador.style.transition = 'none'
        colocar(anterior)
        indicador.getBoundingClientRect()   // obliga al navegador a "dibujar" esa posición antes de seguir

        // 2) Se enciende la transición y se manda al lugar de esta página: ahí se ve el deslizamiento
        requestAnimationFrame(() => {
            indicador.style.transition = ''
            colocar(destino)
        })
    } else {
        indicador.style.transition = 'none'
        colocar(destino)
        indicador.getBoundingClientRect()
        indicador.style.transition = ''
    }

    guardar(destino)

    // Si cambia el tamaño de la ventana, el menú puede cambiar de medidas: se recoloca sin animar
    window.addEventListener('resize', () => {
        indicador.style.transition = 'none'
        const pos = medir()
        colocar(pos)
        guardar(pos)
        indicador.getBoundingClientRect()
        indicador.style.transition = ''
    })
}
