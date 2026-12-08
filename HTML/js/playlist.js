// Las playlists se guardan en MongoDB a través de la API (/api/playlists).
// Cada solicitud lleva el JWT (ver api.js) y el servidor solo devuelve las del usuario.
// Las canciones son objetos de Deezer: { id, titulo, artista, album, portada, portadaGrande, preview }
let playlists = [];
let idPlaylistAbierta = null;
let guardando = false;

// Referencias al HTML
const vistaListado = document.getElementById("vistaListado");
const vistaDetalle = document.getElementById("vistaDetalle");
const contenedorPlaylists = document.getElementById("contenedorPlaylists");
const mensaje = document.getElementById("mensaje");

const detalleNombre = document.getElementById("detalleNombre");
const detalleDescripcion = document.getElementById("detalleDescripcion");
const detalleTotal = document.getElementById("detalleTotal");
const contenedorCanciones = document.getElementById("contenedorCanciones");

const formCrear = document.getElementById("formCrear");
const inputNombre = document.getElementById("inputNombre");
const inputDescripcion = document.getElementById("inputDescripcion");
const errorNombre = document.getElementById("errorNombre");
const btnSubmitCrear = formCrear.querySelector('button[type="submit"]');

const inputBuscarAgregar = document.getElementById("buscarParaAgregar");
const estadoAgregar = document.getElementById("estadoAgregar");
const resultadosAgregar = document.getElementById("resultadosAgregar");
const btnEliminarPlaylist = document.getElementById("btnEliminarPlaylist");

const modalCrear = new bootstrap.Modal(document.getElementById("modalCrear"));
const modalAgregar = new bootstrap.Modal(document.getElementById("modalAgregar"));

const PORTADA_POR_DEFECTO = "../image/logochico.png";

// Siluetas con la forma de las tarjetas mientras responde la API
function mostrarCargando(texto) {
    const silueta = `<div class="col" aria-hidden="true"><div class="card h-100 playlist-card-dark silueta">
            <div class="card-img-top"></div>
            <div class="card-body"><span class="linea w-50"></span><span class="linea w-75"></span><span class="linea corta"></span></div>
        </div></div>`;
    contenedorPlaylists.innerHTML = `<span class="visually-hidden" role="status">${escaparHTML(texto)}</span>` + silueta.repeat(3);
}

// Cambia el texto de un botón mientras se espera la respuesta de la API
function botonCargando(boton, cargando, textoCargando) {
    if (cargando) {
        boton.dataset.textoOriginal = boton.innerHTML;
        boton.disabled = true;
        boton.innerHTML = `<span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>${textoCargando}`;
    } else {
        boton.disabled = false;
        if (boton.dataset.textoOriginal) boton.innerHTML = boton.dataset.textoOriginal;
    }
}

async function cargarPlaylists() {
    mostrarCargando("Cargando tus playlists…");
    try {
        playlists = await apiFetch("/playlists");
        renderListado();
        // Playlists antiguas pueden tener canciones sin portada: se completan con Deezer
        const todas = playlists.flatMap((p) => p.canciones);
        if (todas.some((c) => !c.portada)) {
            await completarCanciones(todas);
            if (idPlaylistAbierta) renderDetalle(); else renderListado();
        }
    } catch (error) {
        contenedorPlaylists.innerHTML = `<div class="col-12"><div class="alert alert-danger mb-0">
                No se pudieron cargar las playlists: ${escaparHTML(error.message)}
            </div></div>`;
    }
}

function buscarPlaylistPorId(id) {
    return playlists.find((p) => p._id === id);
}

// Reemplaza la playlist local por la versión que devolvió la API
function actualizarLocal(playlistActualizada) {
    const pos = playlists.findIndex((p) => p._id === playlistActualizada._id);
    if (pos !== -1) playlists[pos] = playlistActualizada;
}

function mostrarMensaje(texto, tipo) {
    mensaje.className = "alert alert-" + tipo;
    mensaje.textContent = texto;
    mensaje.classList.remove("d-none");
    setTimeout(() => mensaje.classList.add("d-none"), 3000);
}

function portadaDe(c) {
    return escaparHTML((c && c.portada) || PORTADA_POR_DEFECTO);
}

// Carátula de la playlist: mosaico con 4 portadas distintas, o una sola si no alcanzan
function caratulaPlaylist(p, nombre) {
    const portadas = [...new Set(p.canciones.map((c) => c.portada).filter(Boolean))];
    if (portadas.length >= 4) {
        return `<div class="card-img-top mosaico" role="img" aria-label="Portadas de ${nombre}">` +
            portadas.slice(0, 4).map((url) =>
                `<img src="${escaparHTML(url)}" alt="" onerror="this.src='${PORTADA_POR_DEFECTO}'">`).join("") + "</div>";
    }
    const primera = p.canciones[0];
    const src = primera && primera.portadaGrande ? escaparHTML(primera.portadaGrande) : portadaDe(primera);
    return `<img src="${src}" class="card-img-top" alt="Portada de ${nombre}" onerror="this.src='${PORTADA_POR_DEFECTO}'">`;
}

function renderListado() {
    if (playlists.length === 0) {
        contenedorPlaylists.innerHTML = `<div class="col-12"><div class="estado-vacio-oscuro">
                <p class="mb-0">Todavía no tienes playlists.</p>
            </div></div>`;
        return;
    }

    contenedorPlaylists.innerHTML = playlists.map((p) => {
        const nombre = escaparHTML(p.nombre);
        const icono = p.tipo === "favoritos" ? '<i class="fa-solid fa-heart me-1"></i>' : "";

        return `
            <div class="col">
                <div class="card shadow-sm h-100 playlist-card-dark">
                    ${caratulaPlaylist(p, nombre)}
                    <div class="card-body text-light">
                        <h5 class="card-title fw-bold text-truncate">${icono}${nombre}</h5>
                        <p class="card-text playlist-desc-dark">${escaparHTML(p.descripcion || "Sin descripción")}</p>
                        <div class="d-flex justify-content-between align-items-center">
                            <div class="btn-group">
                                <button type="button" class="btn btn-sm btn-morado" onclick="reproducirPlaylist('${p._id}')">
                                    <i class="fa fa-play"></i> Reproducir
                                </button>
                                <button type="button" class="btn btn-sm btn-outline-light" onclick="abrirPlaylist('${p._id}')">Editar</button>
                            </div>
                            <small class="playlist-desc-secundario">${p.canciones.length} canciones</small>
                        </div>
                    </div>
                </div>
            </div>`;
    }).join("");
}

function abrirPlaylist(id) {
    idPlaylistAbierta = id;
    vistaListado.classList.add("d-none");
    vistaDetalle.classList.remove("d-none");
    renderDetalle();
}

function volverAlListado() {
    idPlaylistAbierta = null;
    vistaDetalle.classList.add("d-none");
    vistaListado.classList.remove("d-none");
    renderListado();
}

// Fila de una canción (se usa en el detalle y en el modal de agregar)
function filaCancion(c, numero, botones) {
    return `
        <div class="fila-cancion">
            ${numero !== null ? `<span class="fw-bold playlist-desc-secundario">${numero}</span>` : ""}
            <img class="mini-portada" src="${portadaDe(c)}" alt="Portada de ${escaparHTML(c.titulo)}" onerror="this.src='${PORTADA_POR_DEFECTO}'">
            <div class="cancion-datos">
                <p class="cancion-titulo text-truncate">${escaparHTML(c.titulo)}</p>
                <p class="cancion-artista text-truncate">${escaparHTML(c.artista)}${c.album ? " · " + escaparHTML(c.album) : ""}</p>
            </div>
            ${botones}
        </div>`;
}

function renderDetalle() {
    const playlist = buscarPlaylistPorId(idPlaylistAbierta);
    if (!playlist) {
        volverAlListado();
        return;
    }

    detalleNombre.textContent = playlist.nombre;
    detalleDescripcion.textContent = playlist.descripcion || "Sin descripción";
    detalleTotal.textContent = playlist.canciones.length + " canciones";
    // La playlist de favoritos se maneja desde el corazón del reproductor: no se renombra ni se elimina
    btnEliminarPlaylist.classList.toggle("d-none", playlist.tipo === "favoritos");
    btnEditarPlaylist.classList.toggle("d-none", playlist.tipo === "favoritos");

    if (playlist.canciones.length === 0) {
        contenedorCanciones.innerHTML = `<div class="estado-vacio-oscuro">
                <p class="mb-0">Vacía por ahora. Usa "Agregar canciones".</p>
            </div>`;
        return;
    }

    const total = playlist.canciones.length;
    contenedorCanciones.innerHTML = playlist.canciones.map((c, i) => filaCancion(c, i + 1, `
        <div class="btns-orden">
            <button class="btn-orden" type="button" title="Subir" aria-label="Subir ${escaparHTML(c.titulo)}"
                    data-mover="${Number(c.id)}:-1" onclick="moverCancion(${Number(c.id)}, -1)" ${i === 0 ? "disabled" : ""}>
                <i class="fa fa-chevron-up"></i>
            </button>
            <button class="btn-orden" type="button" title="Bajar" aria-label="Bajar ${escaparHTML(c.titulo)}"
                    data-mover="${Number(c.id)}:1" onclick="moverCancion(${Number(c.id)}, 1)" ${i === total - 1 ? "disabled" : ""}>
                <i class="fa fa-chevron-down"></i>
            </button>
        </div>
        <button class="btn-icono" type="button" title="Reproducir" onclick="reproducirCancion(${Number(c.id)})">
            <i class="fa fa-play"></i>
        </button>
        <button class="btn-icono" type="button" title="Quitar de la playlist" onclick="quitarCancion(${Number(c.id)})">
            <i class="fa fa-xmark"></i>
        </button>`)).join("");
}

// Reproduce la lista en el mini reproductor de esta misma página.
// Si la página no lo tuviera, deja la cola y manda al catálogo como respaldo.
function enviarACatalogo(canciones, idInicio) {
    if (typeof reproducirCola === "function" && document.getElementById("audio")) {
        reproducirCola(canciones.map(cancionParaGuardar), idInicio, true);
        return;
    }
    localStorage.setItem("colaReproduccion", JSON.stringify({
        cola: canciones.map(cancionParaGuardar),
        inicioId: idInicio
    }));
    window.location.href = "catalogo.html";
}

// Suena la canción y después siguen las de la playlist
function reproducirCancion(id) {
    const playlist = buscarPlaylistPorId(idPlaylistAbierta);
    enviarACatalogo(playlist.canciones, id);
}

// ---------- Editar nombre, descripción y orden ----------
const modalEditar = new bootstrap.Modal(document.getElementById("modalEditar"));
const formEditar = document.getElementById("formEditar");
const inputEditarNombre = document.getElementById("inputEditarNombre");
const inputEditarDescripcion = document.getElementById("inputEditarDescripcion");
const errorEditarNombre = document.getElementById("errorEditarNombre");
const btnEditarPlaylist = document.getElementById("btnEditarPlaylist");

function abrirModalEditar() {
    const playlist = buscarPlaylistPorId(idPlaylistAbierta);
    if (!playlist || playlist.tipo === "favoritos") return;
    inputEditarNombre.value = playlist.nombre;
    inputEditarDescripcion.value = playlist.descripcion || "";
    inputEditarNombre.classList.remove("is-invalid");
    modalEditar.show();
}

formEditar.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (guardando) return;
    const playlist = buscarPlaylistPorId(idPlaylistAbierta);
    const nombre = inputEditarNombre.value.trim();

    let error = "";
    if (nombre.length < 3) error = "Debe tener al menos 3 caracteres.";
    else if (playlists.some((p) => p._id !== playlist._id && p.nombre.toLowerCase() === nombre.toLowerCase())) error = "Ya existe una playlist con ese nombre.";
    if (error) {
        inputEditarNombre.classList.add("is-invalid");
        errorEditarNombre.textContent = error;
        return;
    }

    const boton = formEditar.querySelector('button[type="submit"]');
    guardando = true;
    botonCargando(boton, true, "Guardando…");
    try {
        const actualizada = await apiFetch("/playlists/" + playlist._id, {
            method: "PUT",
            body: { nombre, descripcion: inputEditarDescripcion.value.trim() }
        });
        actualizarLocal(actualizada);
        renderDetalle();
        modalEditar.hide();
        mostrarMensaje("Playlist actualizada.", "success");
    } catch (err) {
        inputEditarNombre.classList.add("is-invalid");
        errorEditarNombre.textContent = err.message;
    } finally {
        guardando = false;
        botonCargando(boton, false);
    }
});

inputEditarNombre.addEventListener("input", () => inputEditarNombre.classList.remove("is-invalid"));

// Sube (-1) o baja (+1) una canción dentro de la playlist abierta
async function moverCancion(id, delta) {
    if (guardando) return;
    const playlist = buscarPlaylistPorId(idPlaylistAbierta);
    const desde = playlist.canciones.findIndex((c) => c.id === id);
    const hasta = desde + delta;
    if (desde === -1 || hasta < 0 || hasta >= playlist.canciones.length) return;

    const nuevas = playlist.canciones.slice();
    [nuevas[desde], nuevas[hasta]] = [nuevas[hasta], nuevas[desde]];
    guardando = true;
    try {
        await guardarCanciones(playlist, nuevas);
        // Mantiene el foco en la misma canción para poder seguir moviéndola con el teclado
        const boton = document.querySelector(`[data-mover="${id}:${delta}"]`) || document.querySelector(`[data-mover^="${id}:"]:not(:disabled)`);
        if (boton) boton.focus();
    } catch (error) {
        mostrarMensaje(error.message, "danger");
    } finally {
        guardando = false;
    }
}

// Reproduce la playlist desde la primera canción
function reproducirPlaylist(id) {
    const playlist = buscarPlaylistPorId(id);

    if (playlist.canciones.length === 0) {
        mostrarMensaje("Esa playlist está vacía, agrégale canciones primero.", "warning");
        return;
    }

    enviarACatalogo(playlist.canciones, playlist.canciones[0].id);
}

async function eliminarPlaylist() {
    const playlist = buscarPlaylistPorId(idPlaylistAbierta);
    if (!playlist || guardando) return;
    if (!confirm(`¿Eliminar la playlist "${playlist.nombre}"?`)) return;

    guardando = true;
    botonCargando(btnEliminarPlaylist, true, "Eliminando…");
    try {
        await apiFetch("/playlists/" + playlist._id, { method: "DELETE" });
        playlists = playlists.filter((p) => p._id !== playlist._id);
        volverAlListado();
        mostrarMensaje(`Playlist "${playlist.nombre}" eliminada.`, "success");
    } catch (error) {
        mostrarMensaje(error.message, "danger");
    } finally {
        guardando = false;
        botonCargando(btnEliminarPlaylist, false);
    }
}

formCrear.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (guardando) return;
    const nombre = inputNombre.value.trim();

    let error = "";
    if (nombre === "") error = "El nombre es obligatorio.";
    else if (nombre.length < 3) error = "Debe tener al menos 3 caracteres.";
    else if (playlists.some((p) => p.nombre.toLowerCase() === nombre.toLowerCase())) error = "Ya existe una playlist con ese nombre.";

    if (error !== "") {
        inputNombre.classList.add("is-invalid");
        errorNombre.textContent = error;
        return;
    }

    inputNombre.classList.remove("is-invalid");
    guardando = true;
    botonCargando(btnSubmitCrear, true, "Creando…");
    try {
        const nueva = await apiFetch("/playlists", {
            method: "POST",
            body: { nombre, descripcion: inputDescripcion.value.trim(), canciones: [] }
        });
        playlists.unshift(nueva);
        formCrear.reset();
        modalCrear.hide();
        renderListado();
        mostrarMensaje(`Playlist "${nombre}" creada correctamente.`, "success");
    } catch (err) {
        inputNombre.classList.add("is-invalid");
        errorNombre.textContent = err.message;
    } finally {
        guardando = false;
        botonCargando(btnSubmitCrear, false);
    }
});

inputNombre.addEventListener("input", () => inputNombre.classList.remove("is-invalid"));

// Envía la nueva lista de canciones al servidor
async function guardarCanciones(playlist, canciones) {
    const actualizada = await apiFetch("/playlists/" + playlist._id, {
        method: "PUT",
        body: { canciones: canciones.map(cancionParaGuardar) }
    });
    actualizarLocal(actualizada);
    renderDetalle();
}

async function quitarCancion(id) {
    if (guardando) return;
    const playlist = buscarPlaylistPorId(idPlaylistAbierta);
    const cancion = playlist.canciones.find((c) => c.id === id);
    guardando = true;
    try {
        await guardarCanciones(playlist, playlist.canciones.filter((c) => c.id !== id));
        mostrarMensaje(`Se quitó "${cancion ? cancion.titulo : "la canción"}" de la playlist.`, "success");
    } catch (error) {
        mostrarMensaje(error.message, "danger");
    } finally {
        guardando = false;
    }
}

// ---------- Modal "Agregar canciones": busca en Deezer ----------
let resultadosModal = [];
let seleccionAdaCache = null;
let temporizadorModal = null;
let busquedaModalEnCurso = 0;

function renderResultadosModal() {
    const playlist = buscarPlaylistPorId(idPlaylistAbierta);
    if (!playlist) return;
    resultadosAgregar.innerHTML = resultadosModal.map((c) => {
        const esta = playlist.canciones.some((x) => x.id === c.id);
        return filaCancion(c, null, `
            <button class="btn btn-sm ${esta ? "btn-outline-light" : "btn-morado"} flex-shrink-0" type="button"
                    onclick="alternarDesdeModal(${Number(c.id)})">
                <i class="fa ${esta ? "fa-check" : "fa-plus"} me-1"></i>${esta ? "Agregada" : "Agregar"}
            </button>`);
    }).join("");
}

async function buscarEnModal(texto) {
    const miBusqueda = ++busquedaModalEnCurso;
    estadoAgregar.innerHTML = '<span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> Buscando…';
    try {
        let canciones;
        if (texto === "") {
            if (!seleccionAdaCache) seleccionAdaCache = await obtenerSeleccionAda();
            canciones = seleccionAdaCache;
        } else {
            canciones = await buscarCanciones(texto, 20);
        }
        if (miBusqueda !== busquedaModalEnCurso) return;
        resultadosModal = canciones;
        estadoAgregar.textContent = texto === ""
            ? "Canciones seleccionadas por ADA Music. Escribe para buscar más canciones."
            : (canciones.length ? `${canciones.length} resultados.` : "No se encontraron canciones para tu búsqueda.");
        renderResultadosModal();
    } catch (error) {
        if (miBusqueda !== busquedaModalEnCurso) return;
        resultadosModal = [];
        resultadosAgregar.innerHTML = "";
        estadoAgregar.textContent = "No se pudo realizar la búsqueda: " + error.message;
    }
}

function abrirModalAgregar() {
    inputBuscarAgregar.value = "";
    resultadosAgregar.innerHTML = "";
    modalAgregar.show();
    buscarEnModal("");
}

inputBuscarAgregar.addEventListener("input", () => {
    clearTimeout(temporizadorModal);
    const texto = inputBuscarAgregar.value.trim();
    if (texto.length === 1) return;
    temporizadorModal = setTimeout(() => buscarEnModal(texto), 400);
});

// Agrega la canción a la playlist abierta, o la quita si ya estaba
async function alternarDesdeModal(id) {
    if (guardando) return;
    const playlist = buscarPlaylistPorId(idPlaylistAbierta);
    const cancion = resultadosModal.find((c) => c.id === id);
    if (!playlist || !cancion) return;

    const esta = playlist.canciones.some((c) => c.id === id);
    guardando = true;
    try {
        await guardarCanciones(playlist, esta
            ? playlist.canciones.filter((c) => c.id !== id)
            : [...playlist.canciones, cancion]);
        renderResultadosModal();
        estadoAgregar.textContent = esta
            ? `Se quitó "${cancion.titulo}" de la playlist.`
            : `Se agregó "${cancion.titulo}" a la playlist.`;
    } catch (error) {
        estadoAgregar.textContent = "No se pudo guardar: " + error.message;
    } finally {
        guardando = false;
    }
}

document.getElementById("btnVolver").addEventListener("click", volverAlListado);
document.getElementById("btnReproducirPlaylist").addEventListener("click", () => reproducirPlaylist(idPlaylistAbierta));
btnEliminarPlaylist.addEventListener("click", eliminarPlaylist);
document.getElementById("btnAgregarCanciones").addEventListener("click", abrirModalAgregar);
btnEditarPlaylist.addEventListener("click", abrirModalEditar);

cargarPlaylists();
