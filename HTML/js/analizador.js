// Analizador de audio (Web Audio API). Se carga ANTES de reproductor.js.
// Recorrido del sonido:  <audio>  ->  AnalyserNode  ->  volumen (GainNode)  ->  parlantes
// fondo-musical.js lee de aquí las frecuencias y la forma de onda para animar el fondo.
//
// Cuidado: al conectar un <audio> a Web Audio, el sonido sale SOLO por el AudioContext, y los
// navegadores lo dejan suspendido (mudo) hasta que la persona interactúa con la página.
// Por eso el audio se conecta recién cuando el contexto está funcionando; mientras tanto
// suena directo por el <audio> y el fondo usa su movimiento de reposo.
window.AnalizadorAda = (() => {
    let contexto = null;
    let fuente = null;
    let analizador = null;
    let ganancia = null;
    let elemento = null;
    let alConectar = null;
    let bloqueado = false; // el audio no permite análisis (sin CORS) o no hay Web Audio

    function conectar() {
        if (bloqueado || fuente || !elemento || !contexto || contexto.state !== "running") return;
        try {
            analizador = contexto.createAnalyser();
            analizador.fftSize = 2048;
            analizador.smoothingTimeConstant = 0.78;
            ganancia = contexto.createGain();
            fuente = contexto.createMediaElementSource(elemento);
            fuente.connect(analizador);
            analizador.connect(ganancia);
            ganancia.connect(contexto.destination);
            if (alConectar) alConectar();
        } catch (error) {
            bloqueado = true;
            console.warn("No se pudo analizar el audio:", error);
        }
    }

    function reanudar() {
        if (contexto && contexto.state !== "running") contexto.resume().then(conectar).catch(() => {});
    }

    return {
        // Prepara el <audio>. Debe llamarse antes de asignarle un src:
        // sin crossOrigin el navegador no deja leer las frecuencias de otro dominio
        preparar(audio, callback) {
            elemento = audio;
            alConectar = callback;
            if (!(window.AudioContext || window.webkitAudioContext)) {
                bloqueado = true;
                return;
            }
            audio.crossOrigin = "anonymous";
            ["pointerdown", "keydown"].forEach((tipo) =>
                document.addEventListener(tipo, reanudar, { capture: true, passive: true }));
        },

        // Se llama cada vez que empieza a sonar una canción
        activar() {
            if (bloqueado || !elemento) return;
            if (!contexto) {
                contexto = new (window.AudioContext || window.webkitAudioContext)();
                contexto.addEventListener("statechange", conectar);
            }
            reanudar();
            conectar();
        },

        // Si el audio no carga con CORS, se renuncia al análisis para que la música igual suene
        renunciar() {
            if (fuente || !elemento) return;
            bloqueado = true;
            elemento.removeAttribute("crossorigin");
        },

        conectado: () => fuente !== null,

        // El volumen va después del analizador: el fondo reacciona igual aunque esté bajo
        volumen(nivel) {
            if (ganancia) ganancia.gain.setTargetAtTime(nivel, contexto.currentTime, 0.015);
        },

        sonando: () => Boolean(fuente && contexto.state === "running" && !elemento.paused && !elemento.ended),
        frecuenciaMuestreo: () => (contexto ? contexto.sampleRate : 44100),
        leerFrecuencias: (destino) => analizador.getByteFrequencyData(destino),
        leerOnda: (destino) => analizador.getFloatTimeDomainData(destino)
    };
})();
