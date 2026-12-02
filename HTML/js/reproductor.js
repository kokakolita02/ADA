let indiceActual = 0;

// Si viene de una playlist acá se guardan sus canciones. Si es null sigue el catálogo normal
let cola = null;
// Canción por la que hay que partir cuando se llega desde una playlist
let inicioDesdePlaylist = null;

const audio = document.getElementById("audio");
const portadaImg = document.getElementById("portada");
const nombreCancion = document.getElementById("nombreCancion");
const nombreArtista = document.getElementById("nombreArtista");
const btnPlayPause = document.getElementById("btnPlayPause");
const iconoPlayPause = document.getElementById("iconoPlayPause");
const btnAnterior = document.getElementById("btnAnterior");
const btnSiguiente = document.getElementById("btnSiguiente");
const barraProgreso = document.getElementById("barraProgreso");
const tiempoActual = document.getElementById("tiempoActual");
const tiempoTotal = document.getElementById("tiempoTotal");
const btnFavorito = document.getElementById("btnFavorito");
const iconoFavorito = document.getElementById("iconoFavorito");

// Playlist de favoritos del usuario, traída desde la API (GET /api/playlists/favoritos)
let favoritos = null;
let guardandoFavorito = false;

// Calcula cuál canción sigue (+1) o cuál va antes (-1), respetando la playlist si hay una
function moverIndice(delta) {
    if (cola && cola.length > 0) {
        let pos = cola.indexOf(indiceActual);
        if (pos === -1) pos = 0;
        return cola[(pos + delta + cola.length) % cola.length];
    }
    return (indiceActual + delta + catalogo.length) % catalogo.length;
}

// datos de la canción
function cargarCancion(indice) {
    const cancion = catalogo[indice];
    audio.src = cancion.archivo;
    portadaImg.src = cancion.portada;
    nombreCancion.textContent = cancion.nombre;
    nombreArtista.textContent = cancion.artista;
    barraProgreso.value = 0;
    tiempoActual.textContent = "0:00";
    tiempoTotal.textContent = "0:00";
    actualizarIconoFavorito();
}

// Guarda la canción en el historial
function guardarHistorial() {
    let historial = localStorage.getItem("historial");
    if (historial == null) {
        historial = "";
    }
    historial = catalogo[indiceActual].nombre + "," + historial;
    localStorage.setItem("historial", historial);
}

// Convierte segundos a minutos
function formatearTiempo(segundos) {
    const minutos = Math.floor(segundos / 60);
    const segundosRestantes = Math.floor(segundos % 60);
    const segundosTexto = segundosRestantes < 10 ? "0" + segundosRestantes : segundosRestantes;
    return minutos + ":" + segundosTexto;
}

// Trae la playlist de favoritos del usuario desde la API (el servidor la crea si no existe)
async function cargarFavoritos() {
    if (!btnFavorito) return;
    btnFavorito.disabled = true;
    try {
        favoritos = await apiFetch("/playlists/favoritos");
        btnFavorito.title = "Agregar a favoritos";
    } catch (error) {
        console.error("No se pudieron cargar los favoritos:", error);
        btnFavorito.title = "No se pudieron cargar los favoritos";
    } finally {
        btnFavorito.disabled = favoritos === null;
        actualizarIconoFavorito();
    }
}

// Agrega o saca la canción actual de Favoritos y lo guarda en MongoDB
async function alternarFavorito() {
    if (!favoritos || guardandoFavorito) return;

    const anteriores = favoritos.canciones;
    const nuevas = anteriores.includes(indiceActual)
        ? anteriores.filter((i) => i !== indiceActual)
        : [...anteriores, indiceActual];

    // Se pinta el cambio altiro y se revierte si la API falla
    favoritos.canciones = nuevas;
    actualizarIconoFavorito();
    guardandoFavorito = true;
    btnFavorito.disabled = true;
    try {
        favoritos = await apiFetch("/playlists/" + favoritos._id, {
            method: "PUT",
            body: { canciones: nuevas }
        });
    } catch (error) {
        favoritos.canciones = anteriores;
        alert("No se pudo actualizar favoritos: " + error.message);
    } finally {
        guardandoFavorito = false;
        btnFavorito.disabled = false;
        actualizarIconoFavorito();
    }
}

// Pinta el corazón lleno o vacío
function actualizarIconoFavorito() {
    if (!iconoFavorito) return;
    const esFavorita = favoritos !== null && favoritos.canciones.includes(indiceActual);
    iconoFavorito.classList.toggle("fa-solid", esFavorita);
    iconoFavorito.classList.toggle("fa-regular", !esFavorita);
}

function reproducirPausar() {
    if (audio.paused) {
        audio.play()
            .then(() => {
                iconoPlayPause.classList.remove("fa-play");
                iconoPlayPause.classList.add("fa-pause");
                btnPlayPause.setAttribute("aria-label", "Pausar");
            })
            .catch((error) => {
                console.error("No se pudo reproducir el audio:", error, "src:", audio.src);
            });
    } else {
        audio.pause();
        iconoPlayPause.classList.remove("fa-pause");
        iconoPlayPause.classList.add("fa-play");
        btnPlayPause.setAttribute("aria-label", "Reproducir");
    }
}

function cancionSiguiente() {
    indiceActual = moverIndice(1);
    cargarCancion(indiceActual);
    guardarHistorial();
    audio.play()
        .then(() => {
            iconoPlayPause.classList.remove("fa-play");
            iconoPlayPause.classList.add("fa-pause");
        })
        .catch((error) => {
            console.error("No se pudo reproducir el audio:", error, "src:", audio.src);
        });
}

function cancionAnterior() {
    indiceActual = moverIndice(-1);
    cargarCancion(indiceActual);
    guardarHistorial();
    audio.play()
        .then(() => {
            iconoPlayPause.classList.remove("fa-pause");
            iconoPlayPause.classList.add("fa-play");
        })
        .catch((error) => {
            console.error("No se pudo reproducir el audio:", error, "src:", audio.src);
        });
}

if (audio) {
    // Botones

    btnPlayPause.addEventListener("click", reproducirPausar);
    btnAnterior.addEventListener("click", cancionAnterior);
    btnSiguiente.addEventListener("click", cancionSiguiente);
    btnFavorito.addEventListener("click", alternarFavorito);

    // El icono siempre refleja el estado real del audio (pausa o play)
    audio.addEventListener("play", () => {
        iconoPlayPause.classList.remove("fa-play");
        iconoPlayPause.classList.add("fa-pause");
        btnPlayPause.setAttribute("aria-label", "Pausar");
    });

    audio.addEventListener("pause", () => {
        iconoPlayPause.classList.remove("fa-pause");
        iconoPlayPause.classList.add("fa-play");
        btnPlayPause.setAttribute("aria-label", "Reproducir");
    });

    // Duración de la canción
    audio.addEventListener("loadedmetadata", () => {
        tiempoTotal.textContent = formatearTiempo(audio.duration);
    });

    // Avance de la canción
    audio.addEventListener("timeupdate", () => {
        tiempoActual.textContent = formatearTiempo(audio.currentTime);
        barraProgreso.value = (audio.currentTime / audio.duration) * 100 || 0;
    });

    // Barra de progreso
    barraProgreso.addEventListener("input", () => {
        audio.currentTime = (barraProgreso.value / 100) * audio.duration;
    });

    // Cuando termina pasa a la siguiente
    audio.addEventListener("ended", cancionSiguiente);

    // Error del audio
    audio.addEventListener("error", () => {
        console.error("Error cargando el audio. Revisa la ruta:", audio.src);
    });

    // Canción buscada desde el menú
    let cancionBuscada = localStorage.getItem("cancionBuscada");
    if (cancionBuscada != null) {
        indiceActual = Number(cancionBuscada);
        localStorage.removeItem("cancionBuscada");
    }

    // Si venimos de una playlist, se carga su cola y se parte por la canción elegida
    const colaGuardada = localStorage.getItem("colaReproduccion");
    if (colaGuardada != null) {
        try {
            const datos = JSON.parse(colaGuardada);
            cola = datos.cola;
            indiceActual = datos.inicio;
            inicioDesdePlaylist = datos.inicio;
        } catch (e) {
            cola = null;
        }
        localStorage.removeItem("colaReproduccion");
    }

    cargarCancion(indiceActual);
    cargarFavoritos();
}
