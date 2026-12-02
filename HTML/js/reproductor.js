// Reproductor de ADA Music. Trabaja con una cola de canciones de Deezer
// (objetos { id, titulo, artista, album, portada, portadaGrande, preview }, ver deezer.js).
// Lo usan catalogo.html (reproductor flotante + mini barra) y reproductor.html.

let cola = [];             // canciones que se están reproduciendo, en orden
let posicion = -1;         // índice de la canción actual dentro de la cola
let cancionActual = null;
let registradaEnHistorial = null; // id de la última canción registrada (evita duplicados)
let cargaEnCurso = 0;      // evita que una carga lenta pise a una más nueva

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

// Avisa a la página (por ejemplo al Alpine del catálogo) qué canción está sonando
function avisarCambio() {
    document.dispatchEvent(new CustomEvent("ada:cancion", { detail: cancionActual }));
}

// Pinta los datos de la canción en el reproductor
function mostrarCancion(c) {
    portadaImg.src = c.portadaGrande || c.portada || "../image/logochico.png";
    portadaImg.alt = "Portada de " + c.titulo;
    nombreCancion.textContent = c.titulo;
    nombreArtista.textContent = c.album ? c.artista + " · " + c.album : c.artista;
    barraProgreso.value = 0;
    tiempoActual.textContent = "0:00";
    tiempoTotal.textContent = "0:30";
    actualizarIconoFavorito();
}

// Carga la canción de la posición indicada. Si autoplay es true, además la reproduce
async function cargarPosicion(nuevaPosicion, autoplay) {
    if (!audio || cola.length === 0) return;
    posicion = (nuevaPosicion + cola.length) % cola.length;
    const c = cola[posicion];
    const miCarga = ++cargaEnCurso;

    cancionActual = c;
    registradaEnHistorial = null;
    audio.pause();
    mostrarCancion(c);
    avisarCambio();

    try {
        // El enlace del preview vence a los ~15 minutos: se renueva si hace falta
        await asegurarPreview(c);
    } catch (error) {
        console.error("No se pudo obtener el audio desde Deezer:", error);
    }
    if (miCarga !== cargaEnCurso) return; // el usuario ya eligió otra canción

    mostrarCancion(c);
    avisarCambio();
    if (!c.preview) {
        nombreArtista.textContent = "Esta canción no tiene fragmento disponible en Deezer.";
        return;
    }
    audio.src = c.preview;
    if (autoplay) {
        audio.play().catch((error) => console.log("El navegador bloqueó la reproducción automática:", error));
    }
}

// Reemplaza la cola y parte por la canción con ese id (o por la primera)
function reproducirCola(canciones, idInicio, autoplay = true) {
    cola = canciones.slice();
    const inicio = cola.findIndex((c) => c.id === idInicio);
    return cargarPosicion(inicio === -1 ? 0 : inicio, autoplay);
}

function cancionSiguiente() {
    if (cola.length > 0) cargarPosicion(posicion + 1, true);
}

function cancionAnterior() {
    // Como en otras apps: si ya avanzó unos segundos, "anterior" vuelve al inicio de la misma canción
    if (audio && audio.currentTime > 3) {
        audio.currentTime = 0;
        return;
    }
    if (cola.length > 0) cargarPosicion(posicion - 1, true);
}

// Guarda la canción en el historial del usuario (MongoDB). Una vez por cada vez que se carga
async function registrarEnHistorial(c) {
    if (!c || registradaEnHistorial === c.id) return;
    registradaEnHistorial = c.id;
    try {
        await apiFetch("/historial", { method: "POST", body: { cancion: cancionParaGuardar(c) } });
    } catch (error) {
        registradaEnHistorial = null; // se reintenta la próxima vez que suene
        console.error("No se pudo guardar en el historial:", error);
    }
}

// Convierte segundos a minutos
function formatearTiempo(segundos) {
    if (!isFinite(segundos)) return "0:00";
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

function esFavorita(c) {
    return Boolean(favoritos && c && favoritos.canciones.some((x) => x.id === c.id));
}

// Agrega o saca la canción actual de Favoritos y lo guarda en MongoDB
async function alternarFavorito() {
    if (!favoritos || !cancionActual || guardandoFavorito) return;

    const anteriores = favoritos.canciones;
    const nuevas = esFavorita(cancionActual)
        ? anteriores.filter((x) => x.id !== cancionActual.id)
        : [...anteriores, cancionParaGuardar(cancionActual)];

    // Se pinta el cambio altiro y se revierte si la API falla
    favoritos.canciones = nuevas;
    actualizarIconoFavorito();
    guardandoFavorito = true;
    btnFavorito.disabled = true;
    try {
        favoritos = await apiFetch("/playlists/" + favoritos._id, {
            method: "PUT",
            body: { canciones: nuevas.map(cancionParaGuardar) }
        });
        document.dispatchEvent(new CustomEvent("ada:playlist-actualizada", { detail: favoritos }));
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
    const lleno = esFavorita(cancionActual);
    iconoFavorito.classList.toggle("fa-solid", lleno);
    iconoFavorito.classList.toggle("fa-regular", !lleno);
}

function reproducirPausar() {
    if (!audio.src) return;
    if (audio.paused) {
        audio.play().catch((error) => console.error("No se pudo reproducir el audio:", error, "src:", audio.src));
    } else {
        audio.pause();
    }
}

// Cola que deja otra página (playlists o historial) antes de mandar al reproductor
function leerColaGuardada() {
    const guardada = localStorage.getItem("colaReproduccion");
    if (guardada === null) return null;
    localStorage.removeItem("colaReproduccion");
    try {
        const datos = JSON.parse(guardada);
        if (Array.isArray(datos.cola) && datos.cola.length > 0) return datos;
    } catch (e) {
        console.error("La cola guardada no es válida:", e);
    }
    return null;
}

if (audio) {
    // El historial antiguo (solo nombres en localStorage) ya no se usa
    localStorage.removeItem("historial");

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

    // Se registra en el historial solo cuando de verdad empieza a sonar
    audio.addEventListener("playing", () => registrarEnHistorial(cancionActual));

    audio.addEventListener("loadedmetadata", () => {
        tiempoTotal.textContent = formatearTiempo(audio.duration);
    });

    audio.addEventListener("timeupdate", () => {
        tiempoActual.textContent = formatearTiempo(audio.currentTime);
        barraProgreso.value = (audio.currentTime / audio.duration) * 100 || 0;
    });

    barraProgreso.addEventListener("input", () => {
        if (audio.duration) audio.currentTime = (barraProgreso.value / 100) * audio.duration;
    });

    // Cuando termina el fragmento pasa a la siguiente
    audio.addEventListener("ended", cancionSiguiente);

    // Si el enlace venció mientras estaba cargado, se pide uno nuevo y se reintenta una vez
    audio.addEventListener("error", async () => {
        const c = cancionActual;
        if (!c || c.reintentado) {
            console.error("Error cargando el audio:", audio.src);
            return;
        }
        c.reintentado = true;
        c.preview = "";
        await cargarPosicion(posicion, true);
    });

    cargarFavoritos();
}
