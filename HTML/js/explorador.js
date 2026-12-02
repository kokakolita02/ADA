// Alpine.js del catálogo: canciones seleccionadas por ADA Music + exploración de Deezer.
// Todas las canciones son objetos de deezer.js: { id, titulo, artista, album, portada, portadaGrande, preview }
function explorador() {
    return {
        // Canciones seleccionadas por ADA Music (cargadas desde Deezer por ID)
        seleccion: [],
        cargandoSeleccion: true,
        errorSeleccion: "",

        // Exploración de Deezer: éxitos por género o resultados de búsqueda
        resultados: [],
        cargandoResultados: true,
        errorResultados: "",
        generos: [],
        generoActual: 0,
        artista: null,          // { id, nombre } cuando se llega desde "Artistas destacados"
        busqueda: "",
        ultimaBusqueda: "",
        temporizadorBusqueda: null,
        consultaEnCurso: 0,

        mostrarAyuda: false,

        // Playlists del usuario (para el botón "Agregar a playlist")
        playlists: [],
        cargandoPlaylists: true,
        aviso: "",
        avisoTipo: "success",
        temporizadorAviso: null,

        // Reproductor
        mostrarReproductor: false,
        cancionActual: null,
        reproduciendo: false,
        progreso: 0,

        async init() {
            const audio = document.getElementById("audio");
            if (audio) {
                audio.addEventListener("play", () => { this.reproduciendo = true; });
                audio.addEventListener("pause", () => { this.reproduciendo = false; });
                audio.addEventListener("timeupdate", () => {
                    this.progreso = audio.duration ? (audio.currentTime / audio.duration) * 100 : 0;
                });
            }
            // reproductor.js avisa cada vez que cambia la canción (siguiente, anterior, fin)
            document.addEventListener("ada:cancion", (e) => { this.cancionActual = e.detail; });
            document.addEventListener("ada:playlist-actualizada", (e) => this.reemplazarPlaylist(e.detail));

            // Retoma lo que sonaba en otra página; si llegó una cola nueva, abre el reproductor
            this.reproduciendo = estaSonando();
            iniciarReproduccion().then((origen) => {
                if (origen === "cola") this.mostrarReproductor = true;
            });

            this.cargarPlaylists();
            this.cargarGeneros();

            // Desde "Artistas destacados" del menú: catalogo.html?artista=<id de Deezer>
            const idArtista = Number(new URLSearchParams(window.location.search).get("artista"));
            const cargaDeezer = Number.isInteger(idArtista) && idArtista > 0
                ? this.cargarArtista(idArtista)
                : this.cargarExitos();
            await Promise.all([this.cargarSeleccion(), cargaDeezer]);

            if (this.artista) {
                const titulo = document.getElementById("titulo-deezer");
                if (titulo) titulo.scrollIntoView({ behavior: "smooth", block: "start" });
            }
        },

        async cargarArtista(id) {
            this.artista = { id, nombre: "" };
            obtenerArtista(id)
                .then((a) => { if (this.artista && this.artista.id === id) this.artista = a; })
                .catch((e) => console.error("No se pudo obtener el artista:", e));
            return this.consultar(obtenerTopArtista(id), "No se pudieron cargar las canciones del artista desde Deezer.");
        },

        // Sale de la vista de un artista y quita ?artista= de la URL
        salirDeArtista() {
            if (!this.artista) return;
            this.artista = null;
            history.replaceState(null, "", window.location.pathname);
        },

        async cargarSeleccion() {
            this.cargandoSeleccion = true;
            this.errorSeleccion = "";
            try {
                this.seleccion = await obtenerSeleccionAda();
                if (this.seleccion.length === 0) throw new Error("Deezer no devolvió canciones.");
            } catch (e) {
                console.error("No se pudo cargar la selección de ADA Music:", e);
                this.errorSeleccion = "No se pudieron cargar las canciones seleccionadas desde Deezer. Intenta nuevamente.";
            } finally {
                this.cargandoSeleccion = false;
            }
        },

        async cargarGeneros() {
            try {
                this.generos = await obtenerGeneros();
            } catch (e) {
                console.error("No se pudieron cargar los géneros de Deezer:", e);
                this.generos = [];
            }
        },

        // Ejecuta una consulta a Deezer y descarta la respuesta si ya hay una más nueva
        async consultar(promesa, mensajeError) {
            const miConsulta = ++this.consultaEnCurso;
            this.cargandoResultados = true;
            this.errorResultados = "";
            try {
                const canciones = await promesa;
                if (miConsulta !== this.consultaEnCurso) return;
                this.resultados = canciones;
            } catch (e) {
                if (miConsulta !== this.consultaEnCurso) return;
                console.error(mensajeError, e);
                this.resultados = [];
                this.errorResultados = mensajeError;
            } finally {
                if (miConsulta === this.consultaEnCurso) this.cargandoResultados = false;
            }
        },

        cargarExitos() {
            return this.consultar(obtenerExitos(this.generoActual), "No se pudieron cargar los éxitos de Deezer. Intenta nuevamente.");
        },

        elegirGenero(id) {
            this.salirDeArtista();
            this.generoActual = Number(id);
            this.busqueda = "";
            this.ultimaBusqueda = "";
            this.cargarExitos();
        },

        // Búsqueda en tiempo real: espera a que el usuario deje de escribir
        alEscribir() {
            clearTimeout(this.temporizadorBusqueda);
            const texto = this.busqueda.trim();
            this.salirDeArtista();
            if (texto.length === 0) {
                this.ultimaBusqueda = "";
                this.cargarExitos();
                return;
            }
            if (texto.length < 2) return;
            this.temporizadorBusqueda = setTimeout(() => {
                this.ultimaBusqueda = texto;
                this.consultar(buscarCanciones(texto), "No se pudo buscar en Deezer. Intenta nuevamente.");
            }, 400);
        },

        get tituloResultados() {
            if (this.ultimaBusqueda) return 'Resultados en Deezer para "' + this.ultimaBusqueda + '"';
            if (this.artista) return "Lo más escuchado de " + (this.artista.nombre || "este artista");
            const genero = this.generos.find((g) => g.id === this.generoActual);
            return genero ? "Éxitos en Deezer: " + genero.nombre : "Éxitos del momento en Deezer";
        },

        // La búsqueda también filtra la selección de ADA (por título, artista o álbum)
        normalizar(texto) {
            return String(texto || "")
                .toLowerCase()
                .normalize("NFD")
                .replace(/[̀-ͯ]/g, "");
        },

        get seleccionFiltrada() {
            const texto = this.normalizar(this.busqueda.trim());
            if (texto === "") return this.seleccion;
            return this.seleccion.filter((c) =>
                this.normalizar(c.titulo).includes(texto) ||
                this.normalizar(c.artista).includes(texto) ||
                this.normalizar(c.album).includes(texto)
            );
        },

        // Las dos secciones del catálogo comparten la misma tarjeta en catalogo.html
        get secciones() {
            return [
                {
                    clave: "ada",
                    icono: "fa-star",
                    titulo: "Canciones seleccionadas por ADA Music",
                    subtitulo: "Nuestra selección original, ahora servida desde Deezer.",
                    canciones: this.seleccionFiltrada,
                    cargando: this.cargandoSeleccion,
                    error: this.errorSeleccion,
                    vacio: "Ninguna canción de la selección coincide con tu búsqueda.",
                    reintentar: () => this.cargarSeleccion()
                },
                {
                    clave: "deezer",
                    icono: "fa-compact-disc",
                    titulo: this.tituloResultados,
                    subtitulo: this.ultimaBusqueda
                        ? "Canciones, artistas y álbumes encontrados en todo Deezer."
                        : this.artista
                            ? "Sus canciones más populares en Deezer. Elige un género para volver a los éxitos."
                            : "Lo más escuchado en Deezer ahora mismo.",
                    canciones: this.resultados,
                    cargando: this.cargandoResultados,
                    error: this.errorResultados,
                    vacio: "Deezer no encontró canciones para tu búsqueda.",
                    reintentar: () => this.ultimaBusqueda
                        ? this.consultar(buscarCanciones(this.ultimaBusqueda), "No se pudo buscar en Deezer. Intenta nuevamente.")
                        : this.artista ? this.cargarArtista(this.artista.id) : this.cargarExitos()
                }
            ];
        },

        // ---------- Playlists ----------
        async cargarPlaylists() {
            this.cargandoPlaylists = true;
            try {
                this.playlists = await apiFetch("/playlists");
            } catch (e) {
                console.error("No se pudieron cargar las playlists:", e);
                this.playlists = [];
            } finally {
                this.cargandoPlaylists = false;
            }
        },

        reemplazarPlaylist(actualizada) {
            if (!actualizada) return;
            const pos = this.playlists.findIndex((p) => p._id === actualizada._id);
            if (pos !== -1) this.playlists.splice(pos, 1, actualizada);
        },

        estaEnPlaylist(p, c) {
            return p.canciones.some((x) => x.id === c.id);
        },

        mostrarAviso(texto, tipo = "success") {
            this.aviso = texto;
            this.avisoTipo = tipo;
            clearTimeout(this.temporizadorAviso);
            this.temporizadorAviso = setTimeout(() => { this.aviso = ""; }, 3000);
        },

        // Agrega la canción a la playlist, o la quita si ya estaba
        async alternarEnPlaylist(p, c) {
            if (p.guardando) return;
            const estaba = this.estaEnPlaylist(p, c);
            const canciones = estaba
                ? p.canciones.filter((x) => x.id !== c.id)
                : [...p.canciones, cancionParaGuardar(c)];

            p.guardando = true;
            try {
                const actualizada = await apiFetch("/playlists/" + p._id, {
                    method: "PUT",
                    body: { canciones: canciones.map(cancionParaGuardar) }
                });
                this.reemplazarPlaylist(actualizada);
                // Si es Favoritos y está sonando, el corazón del reproductor se actualiza también
                if (actualizada.tipo === "favoritos" && typeof favoritos !== "undefined") {
                    favoritos = actualizada;
                    actualizarIconoFavorito();
                }
                this.mostrarAviso(estaba
                    ? '"' + c.titulo + '" se quitó de ' + p.nombre + "."
                    : '"' + c.titulo + '" se agregó a ' + p.nombre + ".");
            } catch (e) {
                this.mostrarAviso("No se pudo actualizar la playlist: " + e.message, "danger");
            } finally {
                p.guardando = false;
            }
        },

        // ---------- Reproductor ----------
        get miniVisible() {
            return this.cancionActual !== null && !this.mostrarReproductor;
        },

        // Reproduce la canción usando como cola la sección donde está (selección o resultados)
        reproducir(c, lista) {
            this.mostrarReproductor = true;
            reproducirCola(lista, c.id, true);
        },

        esActual(c) {
            return this.cancionActual !== null && this.cancionActual.id === c.id;
        },

        minimizar() {
            this.mostrarReproductor = false;
        },

        expandir() {
            this.mostrarReproductor = true;
        },

        alternarPlay() {
            reproducirPausar();
        },

        siguiente() { cancionSiguiente(); },
        anterior() { cancionAnterior(); },

        detener() {
            detenerReproduccion();
            this.mostrarReproductor = false;
            this.cancionActual = null;
        }
    };
}
