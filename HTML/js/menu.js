// Menú principal: "Escuchado recientemente", con las últimas canciones del historial
// (GET /api/historial). Si el usuario aún no escucha nada, la sección no se muestra.
(async () => {
    const seccion = document.getElementById("recientes");
    const lista = document.getElementById("listaRecientes");
    if (!seccion || !obtenerToken()) return;

    let canciones = [];

    lista.addEventListener("click", (e) => {
        const tarjeta = e.target.closest("[data-cancion]");
        if (tarjeta) reproducirCola(canciones, Number(tarjeta.dataset.cancion), true);
    });

    try {
        const entradas = await apiFetch("/historial?limite=6");
        canciones = entradas.map((e) => cancionParaGuardar(e.cancion));
    } catch (error) {
        console.error("No se pudo cargar lo escuchado recientemente:", error);
    }

    if (canciones.length === 0) {
        seccion.hidden = true;
        return;
    }

    lista.innerHTML = canciones.map((c) => `
        <div class="col">
            <button type="button" class="tarjeta-reciente" data-cancion="${Number(c.id)}"
                    aria-label="Reproducir ${escaparHTML(c.titulo)} de ${escaparHTML(c.artista)}">
                <span class="reciente-portada">
                    <img src="${escaparHTML(c.portada || "../image/logochico.png")}" alt="" loading="lazy"
                         onerror="this.src='../image/logochico.png'">
                    <i class="fa fa-play" aria-hidden="true"></i>
                </span>
                <span class="reciente-titulo text-truncate">${escaparHTML(c.titulo)}</span>
                <span class="reciente-artista text-truncate">${escaparHTML(c.artista)}</span>
            </button>
        </div>`).join("");
})();
