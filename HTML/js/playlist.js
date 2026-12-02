// Las playlists se guardan en MongoDB a través de la API (/api/playlists).
// Cada solicitud lleva el JWT (ver api.js) y el servidor solo devuelve las del usuario.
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

const selectCancion = document.getElementById("selectCancion");
const btnConfirmarAgregar = document.getElementById("btnConfirmarAgregar");
const btnEliminarPlaylist = document.getElementById("btnEliminarPlaylist");

const modalCrear = new bootstrap.Modal(document.getElementById("modalCrear"));
const modalAgregar = new bootstrap.Modal(document.getElementById("modalAgregar"));

function mostrarCargando(texto) {
    contenedorPlaylists.innerHTML = `<div class="col-12"><div class="estado-vacio-oscuro">
            <div class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></div>
            <span>${escaparHTML(texto)}</span>
        </div></div>`;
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

// Algunas canciones guardadas podrían no existir en el catálogo
function cancionesExistentes(playlist) {
    return playlist.canciones.filter((indice) => catalogo[indice] !== undefined);
}

function renderListado() {
    if (playlists.length === 0) {
        contenedorPlaylists.innerHTML = `<div class="col-12"><div class="estado-vacio-oscuro">
                <p class="mb-0">Todavía no tienes playlists.</p>
            </div></div>`;
        return;
    }

    contenedorPlaylists.innerHTML = playlists.map((p) => {
        const canciones = cancionesExistentes(p);
        const portada = canciones.length > 0 ? catalogo[canciones[0]].portada : "../image/logochico.png";
        const nombre = escaparHTML(p.nombre);
        const icono = p.tipo === "favoritos" ? '<i class="fa-solid fa-heart me-1"></i>' : "";

        return `
            <div class="col">
                <div class="card shadow-sm h-100 playlist-card-dark">
                    <img src="${portada}" class="card-img-top" alt="Portada de ${nombre}"
                         onerror="this.src='../image/logochico.png'">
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
                            <small class="playlist-desc-secundario">${canciones.length} canciones</small>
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

function renderDetalle() {
    const playlist = buscarPlaylistPorId(idPlaylistAbierta);
    if (!playlist) {
        volverAlListado();
        return;
    }
    const canciones = cancionesExistentes(playlist);

    detalleNombre.textContent = playlist.nombre;
    detalleDescripcion.textContent = playlist.descripcion || "Sin descripción";
    detalleTotal.textContent = canciones.length + " canciones";
    // La playlist de favoritos se maneja desde el corazón del reproductor
    btnEliminarPlaylist.classList.toggle("d-none", playlist.tipo === "favoritos");

    if (canciones.length === 0) {
        contenedorCanciones.innerHTML = `<div class="estado-vacio-oscuro">
                <p class="mb-0">Vacía por ahora. Usa "Agregar canciones".</p>
            </div>`;
        return;
    }

    contenedorCanciones.innerHTML = canciones.map((indice, i) => {
        const c = catalogo[indice];
        return `
            <div class="fila-cancion">
                <span class="fw-bold playlist-desc-secundario">${i + 1}</span>
                <img class="mini-portada" src="${c.portada}" alt="Portada de ${c.nombre}" onerror="this.src='../image/logochico.png'">
                <div class="cancion-datos">
                    <p class="cancion-titulo text-truncate">${c.nombre}</p>
                    <p class="cancion-artista text-truncate">${c.artista}</p>
                </div>
                <button class="btn-icono" type="button" title="Reproducir" onclick="reproducirCancion(${indice})">
                    <i class="fa fa-play"></i>
                </button>
                <button class="btn-icono" type="button" title="Quitar de la playlist" onclick="quitarCancion(${indice})">
                    <i class="fa fa-xmark"></i>
                </button>
            </div>`;
    }).join("");
}

// Guarda la cola en localStorage y manda al catálogo, que es donde suena todo
// (la cola es solo un dato temporal de navegación, no un dato privado del usuario)
function enviarACatalogo(cola, inicio) {
    localStorage.setItem("colaReproduccion", JSON.stringify({ cola: cola, inicio: inicio }));
    window.location.href = "catalogo.html";
}

// Suena la canción y después siguen las de la playlist
function reproducirCancion(indice) {
    const playlist = buscarPlaylistPorId(idPlaylistAbierta);
    enviarACatalogo(cancionesExistentes(playlist), indice);
}

// Reproduce la playlist desde la primera canción
function reproducirPlaylist(id) {
    const playlist = buscarPlaylistPorId(id);
    const canciones = cancionesExistentes(playlist);

    if (canciones.length === 0) {
        mostrarMensaje("Esa playlist está vacía, agrégale canciones primero.", "warning");
        return;
    }

    enviarACatalogo(canciones, canciones[0]);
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

function abrirModalAgregar() {
    // Llena el "select" de la pagina con las canciones del catálogo que todavía no están en esta playlist
    const playlist = buscarPlaylistPorId(idPlaylistAbierta);

    selectCancion.innerHTML = "";

    catalogo.forEach((c, indice) => {
        if (!playlist.canciones.includes(indice)) {
            const opcion = document.createElement("option");
            opcion.value = indice;
            opcion.textContent = c.nombre + " - " + c.artista;
            selectCancion.appendChild(opcion);
        }
    });

    if (selectCancion.options.length === 0) {
        selectCancion.innerHTML = `<option value="">Ya agregaste todas las canciones</option>`;
    }

    modalAgregar.show();
}

// Envía la nueva lista de canciones al servidor
async function guardarCanciones(playlist, canciones) {
    const actualizada = await apiFetch("/playlists/" + playlist._id, {
        method: "PUT",
        body: { canciones }
    });
    actualizarLocal(actualizada);
    renderDetalle();
}

async function agregarCancionSeleccionada() {
    const indice = selectCancion.value;
    if (indice === "" || guardando) return;

    const playlist = buscarPlaylistPorId(idPlaylistAbierta);
    guardando = true;
    botonCargando(btnConfirmarAgregar, true, "Agregando…");
    try {
        await guardarCanciones(playlist, [...playlist.canciones, Number(indice)]);
        modalAgregar.hide();
        mostrarMensaje(`Se agregó "${catalogo[indice].nombre}" a la playlist.`, "success");
    } catch (error) {
        modalAgregar.hide();
        mostrarMensaje(error.message, "danger");
    } finally {
        guardando = false;
        botonCargando(btnConfirmarAgregar, false);
    }
}

async function quitarCancion(indice) {
    if (guardando) return;
    const playlist = buscarPlaylistPorId(idPlaylistAbierta);
    guardando = true;
    try {
        await guardarCanciones(playlist, playlist.canciones.filter((i) => i !== indice));
        mostrarMensaje(`Se quitó "${catalogo[indice].nombre}" de la playlist.`, "success");
    } catch (error) {
        mostrarMensaje(error.message, "danger");
    } finally {
        guardando = false;
    }
}

document.getElementById("btnVolver").addEventListener("click", volverAlListado);
document.getElementById("btnReproducirPlaylist").addEventListener("click", () => reproducirPlaylist(idPlaylistAbierta));
btnEliminarPlaylist.addEventListener("click", eliminarPlaylist);
document.getElementById("btnAgregarCanciones").addEventListener("click", abrirModalAgregar);
btnConfirmarAgregar.addEventListener("click", agregarCancionSeleccionada);

cargarPlaylists();
