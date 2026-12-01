// Páginas sencillas del panel: revisa la sesión y activa el botón de cerrar sesión.
import { supabase } from './supabase.js'

const { data: { session } } = await supabase.auth.getSession()

if (!session) {
    window.location.replace('index.html')
}

// signOut() borra la sesión guardada en el navegador; después se vuelve al login
document.getElementById('btnSalir')?.addEventListener('click', async () => {
    await supabase.auth.signOut()
    window.location.href = 'index.html'
})
