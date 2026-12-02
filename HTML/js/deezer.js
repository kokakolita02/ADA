// Conexión con la API pública de Deezer (https://api.deezer.com/).
//
// La API de Deezer no envía cabeceras CORS, así que fetch() desde el navegador
// queda bloqueado. Deezer sí acepta JSONP: se agrega un <script> con
// output=jsonp&callback=<función> y Deezer responde llamando a esa función.
//
// Todas las canciones de la app usan el mismo objeto (ver normalizarCancion):
//   { id, titulo, artista, album, portada, portadaGrande, preview }

const DEEZER_API = 'https://api.deezer.com';
const DEEZER_TIMEOUT_MS = 10000;

// IDs de Deezer de las canciones seleccionadas por ADA Music (el catálogo original del proyecto)
const SELECCION_ADA = [
    3149529061, // ME JALO - Fuerza Regida, Grupo Frontera
    889550902,  // Bichiyal - Bad Bunny
    4208859922, // BbY WOW - KAROL G, Judeline, Rusowsky
    2496106401, // MR. OCTOBER - Bad Bunny
    4195166182, // QUE LOUCURA (Remix) - Dj Exe, Cacau Chuu, Luísa Sonza, Ryan Castro
    1541688132, // CONTANDO OVEJAS - Wos
    1392468602, // Fuji (En Vivo) - Luis Alberto Spinetta
    71195208,   // Los Libros de la Buena Memoria - Invisible (Spinetta)
    10410859,   // Canción para los Días de la Vida - Luis Alberto Spinetta
    446028252,  // Meat Grinder - Madvillain (MF DOOM)
    446028402,  // Eye - Madvillain (MF DOOM)
    2839623462, // Grado #8 - Ober
    63565179,   // Love Me - Lil Wayne
    3833312421, // EN EL AIRE - Baby Jey, Young Weapon
    3281568071  // Sol Mayor - Pedropiedra
];

let contadorJsonp = 0;

// Llama a la API de Deezer con JSONP y devuelve una promesa con la respuesta
function deezerJsonp(ruta, parametros = {}) {
    return new Promise((resolve, reject) => {
        const callback = 'adaDeezer_' + Date.now() + '_' + (contadorJsonp++);
        const query = new URLSearchParams({ ...parametros, output: 'jsonp', callback });
        const script = document.createElement('script');
        let terminado = false;

        const limpiar = () => {
            terminado = true;
            clearTimeout(temporizador);
            delete window[callback];
            script.remove();
        };

        const temporizador = setTimeout(() => {
            if (terminado) return;
            limpiar();
            reject(new Error('El servicio de música no respondió a tiempo.'));
        }, DEEZER_TIMEOUT_MS);

        window[callback] = (datos) => {
            if (terminado) return;
            limpiar();
            if (datos && datos.error) {
                reject(new Error('Error del servicio de música: ' + (datos.error.message || 'error desconocido')));
            } else {
                resolve(datos);
            }
        };

        script.onerror = () => {
            if (terminado) return;
            limpiar();
            reject(new Error('No se pudo conectar con el servicio de música.'));
        };

        script.src = DEEZER_API + ruta + '?' + query.toString();
        document.head.appendChild(script);
    });
}

// Convierte una canción de Deezer al objeto único que usa toda la app
function normalizarCancion(t) {
    const album = t.album || {};
    return {
        id: t.id,
        titulo: t.title_short || t.title || 'Sin título',
        artista: (t.artist && t.artist.name) || 'Artista desconocido',
        album: album.title || '',
        portada: album.cover_medium || album.cover || '',
        portadaGrande: album.cover_big || album.cover_medium || '',
        preview: t.preview || ''
    };
}

// Solo sirven las canciones que se pueden escuchar (tienen fragmento de 30 s)
function conPreview(lista) {
    return lista.filter((t) => t && t.readable !== false && t.preview);
}

async function obtenerCancion(id) {
    return normalizarCancion(await deezerJsonp('/track/' + encodeURIComponent(id)));
}

// Trae varias canciones por ID, manteniendo el orden y omitiendo las que fallen
async function obtenerCanciones(ids) {
    const resultados = await Promise.allSettled(ids.map((id) => obtenerCancion(id)));
    return resultados
        .filter((r) => r.status === 'fulfilled' && r.value.preview)
        .map((r) => r.value);
}

async function obtenerSeleccionAda() {
    return obtenerCanciones(SELECCION_ADA);
}

async function buscarCanciones(texto, limite = 24) {
    const datos = await deezerJsonp('/search', { q: texto, limit: limite });
    return conPreview(datos.data || []).map(normalizarCancion);
}

// Éxitos del momento; genero 0 = todos los géneros
async function obtenerExitos(genero = 0, limite = 24) {
    const datos = await deezerJsonp('/chart/' + encodeURIComponent(genero) + '/tracks', { limit: limite });
    return conPreview(datos.data || []).map(normalizarCancion);
}

// Artistas destacados del menú principal (IDs de Deezer)
const ARTISTAS_DESTACADOS = {
    spinetta: 75041,
    badbunny: 10583405,
    mfdoom: 2857
};

async function obtenerArtista(id) {
    const a = await deezerJsonp('/artist/' + encodeURIComponent(id));
    return { id: a.id, nombre: a.name, imagen: a.picture_medium || '' };
}

// Canciones más escuchadas de un artista
async function obtenerTopArtista(id, limite = 25) {
    const datos = await deezerJsonp('/artist/' + encodeURIComponent(id) + '/top', { limit: limite });
    return conPreview(datos.data || []).map(normalizarCancion);
}

async function obtenerGeneros() {
    const datos = await deezerJsonp('/genre');
    return (datos.data || []).filter((g) => g.id !== 0).map((g) => ({ id: g.id, nombre: g.name }));
}

// Los enlaces de preview de Deezer vencen (~15 min, parámetro exp=<unix>).
// Si el guardado está vencido o le queda menos de 1 minuto, se pide uno nuevo.
function previewVencido(url) {
    if (!url) return true;
    const coincidencia = /exp=(\d+)/.exec(url);
    if (!coincidencia) return false;
    return Number(coincidencia[1]) * 1000 < Date.now() + 60000;
}

// Deja la canción lista para sonar: actualiza preview (y datos faltantes) si hace falta
async function asegurarPreview(cancion) {
    if (!previewVencido(cancion.preview) && cancion.portada) return cancion;
    const fresca = await obtenerCancion(cancion.id);
    Object.assign(cancion, fresca);
    return cancion;
}

// Las playlists antiguas pueden traer canciones incompletas (solo id/título).
// Completa con Deezer las que no tienen portada, sin bloquear si alguna falla.
async function completarCanciones(canciones) {
    const incompletas = canciones.filter((c) => c && c.id && !c.portada);
    await Promise.allSettled(incompletas.map(async (c) => Object.assign(c, await obtenerCancion(c.id))));
    return canciones;
}

// Lo que se envía a la API para guardar en MongoDB (playlists e historial)
function cancionParaGuardar(c) {
    return {
        id: c.id,
        titulo: c.titulo,
        artista: c.artista,
        album: c.album || '',
        portada: c.portada || '',
        portadaGrande: c.portadaGrande || '',
        preview: c.preview || ''
    };
}
