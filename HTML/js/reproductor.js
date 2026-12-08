// Reproductor de ADA Music. Trabaja con una cola de canciones de Deezer
// (objetos { id, titulo, artista, album, portada, portadaGrande, preview }, ver deezer.js).
//
// Lo usan catalogo.html (reproductor flotante), reproductor.html (página completa) y,
// a través de mini-reproductor.js, el resto de las páginas internas (barra inferior).
//
// La música sigue al cambiar de página: el estado (cola, canción, segundo y si estaba
// sonando) se guarda en sessionStorage y la página siguiente lo retoma.
// Volumen y modo repetir se guardan en localStorage como preferencias.

const CLAVE_ESTADO = "adaReproduccion";
const CLAVE_PREFERENCIAS = "adaPreferencias";
const MODOS_REPETIR = ["no", "todas", "una"];

let cola = [];             // canciones que se están reproduciendo, en orden
let posicion = -1;         // índice de la canción actual dentro de la cola
let cancionActual = null;
let registradaEnHistorial = null; // id de la última canción registrada (evita duplicados)
let cargaEnCurso = 0;      // evita que una carga lenta pise a una más nueva
let ultimoGuardado = 0;

const preferencias = leerPreferencias();

const audio = document.getElementById("audio");
const portadaImg = document.getElementById("portada");
const nombreCancion = document.getElementById("nombreCancion");
const nombreArtista = document.getElementById("nombreArtista");
const btnPlayPause = document.getElementById("btnPlayPause");
const iconoPlayPause = document.getElementById("iconoPlayPause");
const btnAnterior = document.getElementById("btnAnterior");
const btnSiguiente = document.getElementById("btnSiguiente");
const barraProgreso = document.getElementById("barraProgreso");   // opcional
const miniProgreso = document.getElementById("miniProgreso");     // opcional (mini reproductor)
const tiempoActual = document.getElementById("tiempoActual");     // opcional
const tiempoTotal = document.getElementById("tiempoTotal");       // opcional
const btnFavorito = document.getElementById("btnFavorito");
const iconoFavorito = document.getElementById("iconoFavorito");
const btnRepetir = document.getElementById("btnRepetir");         // opcional
const indicadorRepetirUna = document.getElementById("indicadorRepetirUna");
const controlVolumen = document.getElementById("volumen");        // opcional
const btnSilencio = document.getElementById("btnSilencio");       // opcional
const iconoVolumen = document.getElementById("iconoVolumen");

// Playlist de favoritos del usuario, traída desde la API (GET /api/playlists/favoritos)
let favoritos = null;
let guardandoFavorito = false;

// ---------- Preferencias (volumen y repetir) ----------
function leerPreferencias() {
    const base = { volumen: 1, silenciado: false, repetir: "todas" };
    try {
        const guardadas = JSON.parse(localStorage.getItem(CLAVE_PREFERENCIAS)) || {};
        if (typeof guardadas.volumen === "number") base.volumen = Math.min(Math.max(guardadas.volumen, 0), 1);
        base.silenciado = guardadas.silenciado === true;
        if (MODOS_REPETIR.includes(guardadas.repetir)) base.repetir = guardadas.repetir;
    } catch (e) { /* se usan los valores por defecto */ }
    return base;
}

function guardarPreferencias() {
    try {
        localStorage.setItem(CLAVE_PREFERENCIAS, JSON.stringify(preferencias));
    } catch (e) { /* sin almacenamiento disponible */ }
}

// ---------- Estado compartido entre páginas ----------
function guardarEstado() {
    if (!audio) return;
    try {
        if (cola.length === 0 || !cancionActual) {
            sessionStorage.removeItem(CLAVE_ESTADO);
            return;
        }
        sessionStorage.setItem(CLAVE_ESTADO, JSON.stringify({
            cola: cola.map(cancionParaGuardar),
            posicion,
            tiempo: audio.currentTime || 0,
            sonando: !audio.paused && !audio.ended
        }));
    } catch (e) { /* sin almacenamiento disponible */ }
}

function leerEstado() {
    try {
        const datos = JSON.parse(sessionStorage.getItem(CLAVE_ESTADO));
        if (datos && Array.isArray(datos.cola) && datos.cola.length > 0) return datos;
    } catch (e) { /* estado dañado: se ignora */ }
    return null;
}

// Avisa a la página (por ejemplo al Alpine del catálogo) qué canción está sonando
function avisarCambio() {
    document.dispatchEvent(new CustomEvent("ada:cancion", { detail: cancionActual }));
}

function obtenerCancionActual() {
    return cancionActual;
}

function estaSonando() {
    return Boolean(audio && !audio.paused && !audio.ended);
}

// Pinta los datos de la canción en el reproductor
function mostrarCancion(c) {
    if (portadaImg) {
        portadaImg.src = c.portadaGrande || c.portada || "../image/logochico.png";
        portadaImg.alt = "Portada de " + c.titulo;
    }
    if (nombreCancion) nombreCancion.textContent = c.titulo;
    if (nombreArtista) nombreArtista.textContent = c.album ? c.artista + " · " + c.album : c.artista;
    if (barraProgreso) barraProgreso.value = 0;
    if (miniProgreso) miniProgreso.style.width = "0%";
    if (tiempoActual) tiempoActual.textContent = "0:00";
    if (tiempoTotal) tiempoTotal.textContent = "0:30";
    actualizarIconoFavorito();
}

// Carga la canción de la posición indicada. Si autoplay es true, además la reproduce
async function cargarPosicion(nuevaPosicion, autoplay, tiempoInicial = 0) {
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
        if (nombreArtista) nombreArtista.textContent = "Esta canción no tiene un fragmento disponible.";
        return;
    }
    audio.src = c.preview;
    if (tiempoInicial > 0) {
        audio.addEventListener("loadedmetadata", () => {
            if (miCarga === cargaEnCurso) audio.currentTime = Math.min(tiempoInicial, audio.duration || tiempoInicial);
        }, { once: true });
    }
    guardarEstado();
    if (autoplay) {
        try {
            await audio.play();
        } catch (error) {
            // El navegador puede bloquear la reproducción automática: queda en pausa lista para tocar
            console.log("Reproducción automática bloqueada por el navegador:", error.name);
        }
    }
}

// Reemplaza la cola y parte por la canción con ese id (o por la primera)
function reproducirCola(canciones, idInicio, autoplay = true) {
    cola = canciones.slice();
    const inicio = cola.findIndex((c) => c.id === idInicio);
    return cargarPosicion(inicio === -1 ? 0 : inicio, autoplay);
}

// Decide cómo arranca el reproductor al abrir una página:
//  'cola'   -> otra página dejó una cola nueva (playlist, historial) y empieza a sonar
//  'estado' -> se retoma lo que sonaba en la página anterior
//  'vacio'  -> no hay nada que reproducir
async function iniciarReproduccion() {
    if (!audio) return "vacio";
    const nueva = leerColaGuardada();
    if (nueva) {
        await reproducirCola(nueva.cola, nueva.inicioId, true);
        return "cola";
    }
    const estado = leerEstado();
    if (estado) {
        cola = estado.cola;
        await cargarPosicion(Number(estado.posicion) || 0, estado.sonando === true, Number(estado.tiempo) || 0);
        // Ya quedó registrada en el historial en la página anterior
        if (cancionActual) registradaEnHistorial = cancionActual.id;
        return "estado";
    }
    return "vacio";
}

// Detiene todo y olvida la cola (botón X del mini reproductor)
function detenerReproduccion() {
    if (!audio) return;
    cargaEnCurso++;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    cola = [];
    posicion = -1;
    cancionActual = null;
    guardarEstado();
    avisarCambio();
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

// Al terminar un fragmento se respeta el modo repetir
function alTerminar() {
    if (preferencias.repetir === "una") {
        audio.currentTime = 0;
        audio.play().catch(() => {});
        return;
    }
    const esLaUltima = posicion === cola.length - 1;
    if (esLaUltima && preferencias.repetir === "no") {
        // Fin de la cola: vuelve a la primera canción, en pausa
        cargarPosicion(0, false);
        return;
    }
    cancionSiguiente();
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

// ---------- Favoritos ----------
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
    if (btnFavorito) btnFavorito.setAttribute("aria-pressed", String(lleno));
}

// ---------- Repetir y volumen ----------
function alternarRepetir() {
    const i = MODOS_REPETIR.indexOf(preferencias.repetir);
    preferencias.repetir = MODOS_REPETIR[(i + 1) % MODOS_REPETIR.length];
    guardarPreferencias();
    pintarRepetir();
}

function pintarRepetir() {
    if (!btnRepetir) return;
    const textos = { no: "Repetir: desactivado", todas: "Repetir: toda la lista", una: "Repetir: esta canción" };
    btnRepetir.classList.toggle("activo", preferencias.repetir !== "no");
    btnRepetir.title = textos[preferencias.repetir];
    btnRepetir.setAttribute("aria-label", textos[preferencias.repetir]);
    if (indicadorRepetirUna) indicadorRepetirUna.hidden = preferencias.repetir !== "una";
}

function aplicarVolumen() {
    if (!audio) return;
    if (window.AnalizadorAda && AnalizadorAda.conectado()) {
        // El volumen se aplica después del analizador para que el fondo reaccione igual
        audio.volume = 1;
        audio.muted = false;
        AnalizadorAda.volumen(preferencias.silenciado ? 0 : preferencias.volumen);
    } else {
        audio.volume = preferencias.volumen;
        audio.muted = preferencias.silenciado;
    }
    if (controlVolumen) controlVolumen.value = Math.round((preferencias.silenciado ? 0 : preferencias.volumen) * 100);
    if (iconoVolumen) {
        const nivel = preferencias.silenciado ? 0 : preferencias.volumen;
        iconoVolumen.className = "fa " + (nivel === 0 ? "fa-volume-xmark" : nivel < 0.5 ? "fa-volume-low" : "fa-volume-high");
    }
    if (btnSilencio) btnSilencio.setAttribute("aria-label", preferencias.silenciado ? "Activar sonido" : "Silenciar");
}

function reproducirPausar() {
    if (!audio || !audio.getAttribute("src")) return;
    if (audio.paused) {
        audio.play().catch((error) => console.error("No se pudo reproducir el audio:", error));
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
    localStorage.removeItem("sugerencias"); // el formulario de sugerencias ya no existe

    // Análisis de frecuencias para el fondo musical (antes de asignar cualquier src)
    if (window.AnalizadorAda) AnalizadorAda.preparar(audio, aplicarVolumen);

    btnPlayPause.addEventListener("click", reproducirPausar);
    btnAnterior.addEventListener("click", cancionAnterior);
    btnSiguiente.addEventListener("click", cancionSiguiente);
    if (btnFavorito) btnFavorito.addEventListener("click", alternarFavorito);
    if (btnRepetir) btnRepetir.addEventListener("click", alternarRepetir);

    if (controlVolumen) {
        controlVolumen.addEventListener("input", () => {
            preferencias.volumen = Number(controlVolumen.value) / 100;
            preferencias.silenciado = preferencias.volumen === 0;
            aplicarVolumen();
            guardarPreferencias();
        });
    }
    if (btnSilencio) {
        btnSilencio.addEventListener("click", () => {
            if (preferencias.silenciado && preferencias.volumen === 0) preferencias.volumen = 0.5;
            preferencias.silenciado = !preferencias.silenciado;
            aplicarVolumen();
            guardarPreferencias();
        });
    }

    // El icono siempre refleja el estado real del audio (pausa o play)
    audio.addEventListener("play", () => {
        iconoPlayPause.classList.remove("fa-play");
        iconoPlayPause.classList.add("fa-pause");
        btnPlayPause.setAttribute("aria-label", "Pausar");
        if (window.AnalizadorAda) AnalizadorAda.activar();
        guardarEstado();
    });

    audio.addEventListener("pause", () => {
        iconoPlayPause.classList.remove("fa-pause");
        iconoPlayPause.classList.add("fa-play");
        btnPlayPause.setAttribute("aria-label", "Reproducir");
        guardarEstado();
    });

    // Se registra en el historial solo cuando de verdad empieza a sonar
    audio.addEventListener("playing", () => registrarEnHistorial(cancionActual));

    audio.addEventListener("loadedmetadata", () => {
        if (tiempoTotal) tiempoTotal.textContent = formatearTiempo(audio.duration);
    });

    audio.addEventListener("timeupdate", () => {
        const porcentaje = (audio.currentTime / audio.duration) * 100 || 0;
        if (tiempoActual) tiempoActual.textContent = formatearTiempo(audio.currentTime);
        if (barraProgreso) barraProgreso.value = porcentaje;
        if (miniProgreso) miniProgreso.style.width = porcentaje + "%";
        // Se guarda el segundo actual cada ~2 s para retomarlo en la próxima página
        if (Date.now() - ultimoGuardado > 2000) {
            ultimoGuardado = Date.now();
            guardarEstado();
        }
    });

    if (barraProgreso) {
        barraProgreso.addEventListener("input", () => {
            if (audio.duration) audio.currentTime = (barraProgreso.value / 100) * audio.duration;
        });
    }

    audio.addEventListener("ended", alTerminar);

    // Si el enlace venció mientras estaba cargado, se pide uno nuevo. Si vuelve a fallar,
    // se intenta por última vez sin analizar el audio (por si ese servidor no permite CORS)
    audio.addEventListener("error", async () => {
        const c = cancionActual;
        if (!c || !audio.getAttribute("src")) return;
        c.reintentos = (c.reintentos || 0) + 1;
        if (c.reintentos > 2) {
            console.error("Error cargando el audio:", audio.src);
            return;
        }
        if (c.reintentos === 2 && window.AnalizadorAda) AnalizadorAda.renunciar();
        c.preview = "";
        await cargarPosicion(posicion, true);
    });

    // Al salir de la página se guarda el segundo exacto y si estaba sonando
    window.addEventListener("pagehide", guardarEstado);

    // Barra espaciadora: reproducir / pausar (salvo cuando se escribe o se usa un botón)
    document.addEventListener("keydown", (e) => {
        if (e.code !== "Space" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        const t = e.target;
        if (t.closest && t.closest("input, textarea, select, button, a, [contenteditable='true'], .modal.show")) return;
        if (!cancionActual) return;
        e.preventDefault();
        reproducirPausar();
    });

    aplicarVolumen();
    pintarRepetir();
    cargarFavoritos();
}
