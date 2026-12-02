// Funciones compartidas para hablar con la API protegida por JWT.
// Nginx redirige /api/ hacia Express, por eso se usan rutas relativas al dominio.
const API_BASE = '/api';

function obtenerToken() {
    return localStorage.getItem('token');
}

// Borra la sesión del navegador y vuelve al login
function cerrarSesion(motivo) {
    // Detiene la música y olvida la cola para que no siga sonando para otro usuario
    if (typeof detenerReproduccion === 'function') detenerReproduccion();
    try { sessionStorage.removeItem('adaReproduccion'); } catch (e) { /* sin almacenamiento */ }
    localStorage.removeItem('token');
    localStorage.removeItem('usuarioLogueado');
    localStorage.removeItem('nombreUsuario');
    localStorage.removeItem('fotoPerfil');
    const extra = motivo ? '&sesion=' + encodeURIComponent(motivo) : '';
    window.location.href = '../html/index.html?vista=login' + extra;
}

// fetch() con la cabecera Authorization: Bearer <token>.
// Si la API responde 401 (sin token, inválido o vencido) se cierra la sesión.
async function apiFetch(ruta, opciones = {}) {
    const token = obtenerToken();
    // Sin token no hay sesión: se va al login sin llamar a la API
    if (!token) {
        cerrarSesion();
        throw new Error('Debes iniciar sesión.');
    }
    const headers = { ...(opciones.headers || {}) };
    const config = { ...opciones, headers };

    if (opciones.body !== undefined) {
        headers['Content-Type'] = 'application/json';
        config.body = JSON.stringify(opciones.body);
    }
    headers['Authorization'] = 'Bearer ' + token;

    const res = await fetch(API_BASE + ruta, config);

    let datos = null;
    try {
        datos = await res.json();
    } catch (e) {
        datos = null;
    }

    if (res.status === 401) {
        cerrarSesion('expirada');
        throw new Error('Tu sesión expiró. Inicia sesión nuevamente.');
    }
    if (!res.ok) {
        throw new Error((datos && datos.mensaje) || 'Error ' + res.status + ' al comunicarse con la API.');
    }
    return datos;
}

// Evita que nombres o descripciones escritos por el usuario se interpreten como HTML
function escaparHTML(texto) {
    return String(texto)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
