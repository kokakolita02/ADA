// Barra inferior de reproducción para las páginas que no tienen reproductor propio
// (menú, playlists, historial y perfil). Se carga ANTES de reproductor.js: crea los
// elementos con los mismos id que usa reproductor.js y luego retoma lo que sonaba.
(function () {
    if (document.getElementById("audio")) return; // la página ya tiene su reproductor

    const barra = document.createElement("div");
    barra.className = "mini-reproductor";
    barra.id = "miniReproductor";
    barra.setAttribute("role", "region");
    barra.setAttribute("aria-label", "Mini reproductor");
    barra.style.display = "none";
    barra.innerHTML = `
        <div class="mini-progreso" id="miniProgreso" style="width: 0%"></div>
        <a class="mini-info text-decoration-none text-white" href="reproductor.html" aria-label="Abrir reproductor" title="Abrir reproductor">
            <img id="portada" src="../image/logochico.png" alt="" onerror="this.src='../image/logochico.png'">
            <div class="mini-textos">
                <p class="mini-titulo" id="nombreCancion"></p>
                <p class="mini-artista" id="nombreArtista"></p>
            </div>
        </a>
        <div class="mini-controles">
            <button type="button" class="btn-icono mini-opcional" id="btnFavorito" aria-label="Agregar a favoritos" title="Favorito">
                <i id="iconoFavorito" class="fa-regular fa-heart" aria-hidden="true"></i>
            </button>
            <button type="button" class="btn-icono mini-opcional" id="btnAnterior" aria-label="Canción anterior">
                <i class="fa fa-step-backward" aria-hidden="true"></i>
            </button>
            <button type="button" class="btn-icono mini-play" id="btnPlayPause" aria-label="Reproducir">
                <i id="iconoPlayPause" class="fa fa-play" aria-hidden="true"></i>
            </button>
            <button type="button" class="btn-icono mini-opcional" id="btnSiguiente" aria-label="Canción siguiente">
                <i class="fa fa-step-forward" aria-hidden="true"></i>
            </button>
            <button type="button" class="btn-icono" id="btnCerrarMini" aria-label="Detener y cerrar" title="Detener y cerrar">
                <i class="fa fa-xmark" aria-hidden="true"></i>
            </button>
        </div>
        <audio id="audio"></audio>`;
    document.body.appendChild(barra);

    // La barra solo se ve cuando hay una canción cargada
    document.addEventListener("ada:cancion", (e) => {
        const hay = Boolean(e.detail);
        barra.style.display = hay ? "" : "none";
        document.body.style.paddingBottom = hay ? "80px" : "";
    });

    document.addEventListener("DOMContentLoaded", () => {
        if (typeof iniciarReproduccion !== "function" || !obtenerToken()) return;
        document.getElementById("btnCerrarMini").addEventListener("click", detenerReproduccion);
        iniciarReproduccion();
    });
})();
