// Página de facturación: pestañas y coordinación entre el listado, el formulario y la hoja.
import { supabase } from './supabase.js'
import { iniciarLista } from './factura-lista.js'
import { iniciarNueva } from './factura-nueva.js'
import { iniciarHoja } from './factura-hoja.js'

// Sin sesión no hay permiso para leer ni guardar: se devuelve al login
const { data: { session } } = await supabase.auth.getSession()

if (!session) {
    window.location.replace('index.html')
} else {
    iniciar()
}

function iniciar() {
    // ---------- Pestañas ----------
    const tabs = [...document.querySelectorAll('.tab')]
    const paneles = [...document.querySelectorAll('[role="tabpanel"]')]

    function activarTab(tab, darFoco = false) {
        tabs.forEach((t) => {
            const activa = t === tab
            t.setAttribute('aria-selected', activa)
            t.tabIndex = activa ? 0 : -1
        })
        paneles.forEach((p) => {
            p.hidden = p.id !== tab.getAttribute('aria-controls')
        })
        if (darFoco) tab.focus()
    }

    const abrirTab = (id) => activarTab(document.getElementById(id))

    tabs.forEach((tab, i) => {
        tab.addEventListener('click', () => activarTab(tab))

        // Flechas izquierda/derecha cambian de pestaña
        tab.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowRight') activarTab(tabs[(i + 1) % tabs.length], true)
            if (e.key === 'ArrowLeft') activarTab(tabs[(i - 1 + tabs.length) % tabs.length], true)
        })
    })

    // Botones y enlaces que abren una pestaña concreta
    document.querySelectorAll('[data-abrir-tab]').forEach((el) => {
        el.addEventListener('click', (e) => {
            e.preventDefault()
            abrirTab(el.dataset.abrirTab)
        })
    })

    // ---------- Las tres piezas ----------
    const hoja = iniciarHoja()

    const nueva = iniciarNueva({
        // Cada vez que se guarda un borrador, se refresca el listado
        alCambiar: () => lista.recargar(),
        // Al generar: se refresca el listado y se abre la hoja para adjuntar fotos y descargar
        alGenerar: async (id) => {
            await lista.recargar()
            await hoja.mostrar(id)
            abrirTab('tab-vista')
        },
    })

    const lista = iniciarLista({
        alVer: async (id) => {
            await hoja.mostrar(id)
            abrirTab('tab-vista')
        },
        alContinuar: async (id) => {
            await nueva.cargar(id)
            abrirTab('tab-nueva')
        },
    })

    // ---------- Cerrar sesión ----------
    // signOut() borra la sesión guardada en el navegador; después se vuelve al login
    document.getElementById('btnSalir').addEventListener('click', async () => {
        await supabase.auth.signOut()
        window.location.href = 'index.html'
    })
}
