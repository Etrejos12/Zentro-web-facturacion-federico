// Página de inicio: números del resumen leídos desde Supabase.
import { supabase } from './supabase.js'

// Sin sesión no hay permiso para leer: se devuelve al login
const { data: { session } } = await supabase.auth.getSession()

if (!session) {
    window.location.replace('index.html')
} else {
    cargarTotalClientes()
}

async function cargarTotalClientes() {
    // count: 'exact' le pide a la base que CUENTE las filas;
    // head: true le dice que no mande las filas, solo el número (más rápido y liviano).
    const { count, error } = await supabase
        .from('clientes')
        .select('documento', { count: 'exact', head: true })

    if (error) {
        console.error(error)
        return   // si falla, se deja lo que ya había en pantalla
    }

    document.getElementById('totalClientes').textContent = count
}
