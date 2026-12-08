// Ambiente del reproductor. Se carga después de reproductor.js y hace dos cosas:
//  1. Colores según la portada: saca el tono dominante del álbum que suena y lo comparte con
//     fondo-musical.js (escena 3D) y con el CSS (--ada-ambiente). En pausa vuelve el morado de ADA.
//  2. Modo inmersivo: deja solo la portada, el título y el fondo musical a pantalla completa.
window.AmbienteAda = (() => {
    const elementoAudio = document.getElementById("audio");
    const paletas = new Map();  // id de canción -> paleta (o null si la portada no tiene color)
    let paletaCancion = null;
    let paletaActiva = null;    // null = colores de ADA
    let esperaPausa = null;

    // ---------- 1. Colores según la portada ----------

    function hslARgb(h, s, l) {
        const a = s * Math.min(l, 1 - l);
        const canal = (n) => {
            const k = (n + h / 30) % 12;
            return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
        };
        return [canal(0), canal(8), canal(4)];
    }

    // A igual "l", un amarillo se ve mucho más claro que un azul: se busca la luz que
    // da el mismo brillo percibido, para que el texto se lea igual con cualquier portada
    function colorConBrillo(h, s, brillo) {
        let min = 0, max = 1, color = [0, 0, 0];
        for (let i = 0; i < 14; i++) {
            const l = (min + max) / 2;
            color = hslARgb((h + 360) % 360, s, l);
            const luz = 0.299 * color[0] + 0.587 * color[1] + 0.114 * color[2];
            if (luz < brillo) min = l; else max = l;
        }
        return color;
    }

    // Tono dominante: cada píxel vota por su tono y pesan más los colores vivos
    function paletaDeImagen(img) {
        const lado = 40;
        const lienzo = document.createElement("canvas");
        lienzo.width = lienzo.height = lado;
        const ctx = lienzo.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, lado, lado);
        const datos = ctx.getImageData(0, 0, lado, lado).data;

        const votos = new Float32Array(36);
        let total = 0;
        for (let i = 0; i < datos.length; i += 4) {
            const r = datos[i] / 255, g = datos[i + 1] / 255, b = datos[i + 2] / 255;
            const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
            if (d < 0.08) continue; // grises, blancos y negros no votan
            let h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
            votos[Math.floor(h * 6) % 36] += d * d;
            total += d * d;
        }
        // Portada en blanco y negro: se mantiene el morado de ADA
        if (total / (lado * lado) < 0.012) return null;

        let mejor = 0, puntaje = -1;
        for (let i = 0; i < 36; i++) {
            const suma = votos[(i + 35) % 36] + votos[i] * 2 + votos[(i + 1) % 36];
            if (suma > puntaje) { puntaje = suma; mejor = i; }
        }
        const h = mejor * 10 + 5;
        return {
            fondo: colorConBrillo(h, 0.5, 0.085),
            medio: colorConBrillo(h, 0.55, 0.3),
            acento: colorConBrillo(h + 18, 0.6, 0.28),
            brillo: colorConBrillo(h + 10, 0.75, 0.62)
        };
    }

    function leerPaleta(cancion) {
        return new Promise((resolve) => {
            if (!cancion.portada) return resolve(null);
            const img = new Image();
            img.crossOrigin = "anonymous"; // sin esto el navegador no deja leer los píxeles
            img.onload = () => {
                try { resolve(paletaDeImagen(img)); } catch (e) { resolve(null); }
            };
            img.onerror = () => resolve(null);
            img.src = cancion.portada;
        });
    }

    function aplicar(paleta) {
        paletaActiva = paleta;
        const raiz = document.documentElement.style;
        if (paleta) raiz.setProperty("--ada-ambiente", paleta.brillo.map((v) => Math.round(v * 255)).join(", "));
        else raiz.removeProperty("--ada-ambiente");
    }

    function actualizar() {
        clearTimeout(esperaPausa);
        if (elementoAudio && !elementoAudio.paused) {
            aplicar(paletaCancion);
        } else {
            // Al pasar de una canción a otra hay una pausa mínima: se espera para no parpadear
            esperaPausa = setTimeout(() => aplicar(null), 900);
        }
    }

    async function alCambiarCancion(cancion) {
        if (!cancion) {
            paletaCancion = null;
            actualizar();
            return;
        }
        if (!paletas.has(cancion.id)) paletas.set(cancion.id, await leerPaleta(cancion));
        const actual = obtenerCancionActual();
        if (!actual || actual.id !== cancion.id) return; // ya se eligió otra
        paletaCancion = paletas.get(cancion.id);
        actualizar();
    }

    // ---------- 2. Modo inmersivo ----------

    const boton = document.getElementById("btnInmersivo");
    let esperaControles = null;

    const enInmersivo = () => document.body.classList.contains("modo-inmersivo");

    // Los controles aparecen al mover el mouse o tocar, y se esconden solos
    function mostrarControles() {
        if (!enInmersivo()) return;
        document.body.classList.remove("controles-ocultos");
        clearTimeout(esperaControles);
        esperaControles = setTimeout(() => {
            if (enInmersivo() && estaSonando()) document.body.classList.add("controles-ocultos");
        }, 3000);
    }

    function cambiarInmersivo(activar) {
        if (!boton || activar === enInmersivo()) return;
        document.body.classList.toggle("modo-inmersivo", activar);
        document.body.classList.remove("controles-ocultos");
        const texto = activar ? "Salir del modo inmersivo" : "Modo inmersivo";
        boton.title = texto;
        boton.setAttribute("aria-label", texto);
        boton.firstElementChild.className = "fa " + (activar ? "fa-compress" : "fa-expand");
        document.dispatchEvent(new CustomEvent("ada:fondo"));

        if (activar) {
            // En iPhone no existe la pantalla completa para páginas: el modo funciona igual
            const raiz = document.documentElement;
            if (raiz.requestFullscreen) raiz.requestFullscreen().catch(() => {});
            mostrarControles();
        } else {
            clearTimeout(esperaControles);
            if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        }
    }

    if (elementoAudio) {
        document.addEventListener("ada:cancion", (e) => alCambiarCancion(e.detail));
        elementoAudio.addEventListener("play", () => { actualizar(); mostrarControles(); });
        elementoAudio.addEventListener("pause", () => { actualizar(); mostrarControles(); });
        if (obtenerCancionActual()) alCambiarCancion(obtenerCancionActual());
    }

    if (boton) {
        boton.addEventListener("click", () => {
            cambiarInmersivo(!enInmersivo());
            boton.blur(); // así la barra espaciadora vuelve a pausar la música
        });
        // Salir con Esc, con o sin pantalla completa
        document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) cambiarInmersivo(false); });
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape") cambiarInmersivo(false);
            else mostrarControles();
        });
        ["pointermove", "pointerdown", "focusin"].forEach((tipo) =>
            document.addEventListener(tipo, mostrarControles, { passive: true }));
    }

    return {
        paleta: () => paletaActiva,
        inmersivo: enInmersivo
    };
})();
