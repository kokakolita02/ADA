// Fondo 3D de ADA Music con Three.js, reactivo a la música.
//
//  - Terreno de frecuencias: cada línea es el espectro de un instante. La más cercana es el
//    presente y las demás se alejan hacia el horizonte. Graves al centro, agudos a los lados.
//  - Osciloscopio: la onda que cruza el horizonte es la forma de onda real del audio,
//    la misma idea que la onda del logo.
//  - El resplandor del horizonte late con los graves.
//
// Sin música queda un oscilador suave en reposo. Los datos vienen de analizador.js.
// Si no hay WebGL o Three.js no carga, la página sigue igual con el degradado de tema.css.

const URL_THREE = "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
const CLAVE_FONDO = "adaFondo"; // "pausado" si la persona detuvo la animación

const BANDAS = 64;          // frecuencias por línea
const FILAS = 60;           // líneas del terreno
const COLUMNAS = 192;       // puntos por línea
const PUNTOS_ONDA = 320;    // puntos del osciloscopio
const LINEAS_POR_SEGUNDO = 22;

const rgb = (hex) => [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
const COLOR = { fondo: rgb(0x1e123a), medio: rgb(0x5a3c9e), acento: rgb(0x7c2d82), brillo: rgb(0xc77dd0) };

const COLOR_ADA = Object.fromEntries(Object.entries(COLOR).map(([k, v]) => [k, v.slice()]));

const movimientoReducido = window.matchMedia("(prefers-reduced-motion: reduce)");
const pantallaTactil = window.matchMedia("(pointer: coarse)").matches;

function fondoPausado() {
    try { return localStorage.getItem(CLAVE_FONDO) === "pausado"; } catch (e) { return false; }
}

async function iniciarFondo() {
    const THREE = await import(URL_THREE);

    const lienzo = document.createElement("canvas");
    lienzo.id = "fondo-musical";
    lienzo.setAttribute("aria-hidden", "true");
    const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: !pantallaTactil, powerPreference: "low-power" });
    document.body.prepend(lienzo);

    const escena = new THREE.Scene();
    const camara = new THREE.PerspectiveCamera(52, 1, 0.1, 100);

    // ---------- Resplandor del horizonte ----------
    const uniformes = {
        uTiempo: { value: 0 },
        uGraves: { value: 0 },
        uEnergia: { value: 0 },
        uAspecto: { value: 1 },
        uHorizonte: { value: 0.5 },
        uIntensidad: { value: 1 } // sube en el modo inmersivo
    };
    const resplandor = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.ShaderMaterial({
            depthTest: false, depthWrite: false,
            uniforms: { ...uniformes, uFondo: { value: COLOR.fondo }, uMedio: { value: COLOR.medio }, uAcento: { value: COLOR.acento } },
            vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }",
            fragmentShader: `
                varying vec2 vUv;
                uniform float uGraves, uEnergia, uAspecto, uHorizonte;
                uniform vec3 uFondo, uMedio, uAcento;
                void main() {
                    vec2 p = vec2((vUv.x - 0.5) * min(uAspecto, 1.6), (vUv.y - uHorizonte) * 1.9);
                    float d = length(p);
                    vec3 c = uFondo * (0.82 + 0.18 * vUv.y);
                    c += uMedio * exp(-d * d * 5.0) * (0.22 + 0.28 * uGraves);
                    c += uAcento * exp(-d * d * 16.0) * (0.16 + 0.5 * uGraves);
                    // Ruido mínimo para que el degradado no se vea en franjas
                    c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
                    gl_FragColor = vec4(c, 1.0);
                }`
        })
    );
    resplandor.frustumCulled = false;
    resplandor.renderOrder = -1;
    escena.add(resplandor);

    // ---------- Terreno de frecuencias ----------
    // El historial del espectro vive en una textura circular: cada paso escribe una sola fila
    const historial = new Uint8Array(BANDAS * FILAS);
    const textura = new THREE.DataTexture(historial, BANDAS, FILAS, THREE.RedFormat, THREE.UnsignedByteType);
    textura.magFilter = textura.minFilter = THREE.LinearFilter;
    textura.wrapT = THREE.RepeatWrapping;
    textura.unpackAlignment = 1;
    textura.needsUpdate = true;

    const posiciones = new Float32Array(FILAS * COLUMNAS * 3);
    const indices = [];
    for (let f = 0; f < FILAS; f++) {
        for (let c = 0; c < COLUMNAS; c++) {
            const i = f * COLUMNAS + c;
            posiciones[i * 3] = (c / (COLUMNAS - 1)) * 2 - 1; // -1..1 a lo ancho
            posiciones[i * 3 + 1] = f;                        // antigüedad de la línea
            if (c < COLUMNAS - 1) indices.push(i, i + 1);
        }
    }
    const geometriaTerreno = new THREE.BufferGeometry();
    geometriaTerreno.setAttribute("position", new THREE.BufferAttribute(posiciones, 3));
    geometriaTerreno.setIndex(indices);

    const uniformesTerreno = {
        ...uniformes,
        uEspectro: { value: textura },
        uCabeza: { value: 0 },
        uAvance: { value: 0 },
        uMedio: { value: COLOR.medio },
        uBrillo: { value: COLOR.brillo }
    };
    const terreno = new THREE.LineSegments(geometriaTerreno, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: false,
        blending: THREE.AdditiveBlending,
        uniforms: uniformesTerreno,
        vertexShader: `
            uniform sampler2D uEspectro;
            uniform float uCabeza, uAvance, uTiempo, uEnergia;
            varying float vAltura, vAlfa;
            void main() {
                float lado = abs(position.x);
                float edad = position.y;
                float fila = (uCabeza - edad + 0.5) / ${FILAS.toFixed(1)};
                float nivel = texture2D(uEspectro, vec2(lado * 0.97 + 0.015, fila)).r;

                // Oscilador en reposo: ondas lentas que ceden el paso cuando hay música
                float lejos = edad + uAvance;
                float reposo = sin(position.x * 5.0 + uTiempo * 0.55 + lejos * 0.16)
                             * sin(position.x * 2.3 - uTiempo * 0.35 + lejos * 0.09);
                reposo = (0.5 + 0.5 * reposo) * 0.34 * (1.0 - 0.75 * uEnergia);

                float bordes = smoothstep(1.0, 0.72, lado);
                float altura = (nivel * 2.5 + reposo) * bordes;
                vec3 p = vec3(position.x * 15.0, altura - 1.6, 3.0 - lejos * 0.42);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);

                float cerca = smoothstep(0.0, 5.0, lejos);
                float fondo = 1.0 - smoothstep(${(FILAS * 0.45).toFixed(1)}, ${(FILAS - 1).toFixed(1)}, lejos);
                vAltura = nivel * bordes;
                vAlfa = cerca * fondo * bordes;
            }`,
        fragmentShader: `
            uniform vec3 uMedio, uBrillo;
            uniform float uIntensidad;
            varying float vAltura, vAlfa;
            void main() {
                float calor = smoothstep(0.05, 0.7, vAltura);
                gl_FragColor = vec4(mix(uMedio, uBrillo, calor), vAlfa * mix(0.3, 0.66, calor) * uIntensidad);
            }`
    }));
    terreno.frustumCulled = false;
    escena.add(terreno);

    // ---------- Osciloscopio ----------
    // Una cinta con borde suave (las líneas de WebGL miden 1 px y no pueden brillar)
    const cinta = new Float32Array(PUNTOS_ONDA * 2 * 3);
    const lados = new Float32Array(PUNTOS_ONDA * 2);
    const indicesCinta = [];
    for (let i = 0; i < PUNTOS_ONDA; i++) {
        const x = (i / (PUNTOS_ONDA - 1)) * 2 - 1;
        cinta[i * 6] = cinta[i * 6 + 3] = x;
        lados[i * 2] = 1;
        lados[i * 2 + 1] = -1;
        if (i < PUNTOS_ONDA - 1) indicesCinta.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const geometriaOnda = new THREE.BufferGeometry();
    const atributoOnda = new THREE.BufferAttribute(cinta, 3).setUsage(THREE.DynamicDrawUsage);
    geometriaOnda.setAttribute("position", atributoOnda);
    geometriaOnda.setAttribute("lado", new THREE.BufferAttribute(lados, 1));
    geometriaOnda.setIndex(indicesCinta);
    const onda = new THREE.Mesh(geometriaOnda, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { ...uniformes, uBrillo: { value: COLOR.brillo } },
        vertexShader: `
            attribute float lado;
            uniform float uHorizonte;
            varying float vLado, vX;
            void main() {
                vLado = lado; vX = position.x;
                gl_Position = vec4(position.x, uHorizonte * 2.0 - 1.0 + position.y + lado * 0.03, 0.0, 1.0);
            }`,
        fragmentShader: `
            uniform vec3 uBrillo;
            uniform float uEnergia;
            varying float vLado, vX;
            void main() {
                float d = abs(vLado);
                float nucleo = exp(-d * d * 90.0);
                float halo = exp(-d * d * 7.0) * (1.0 - d) * 0.3;
                float bordes = smoothstep(1.0, 0.55, abs(vX));
                gl_FragColor = vec4(uBrillo, (nucleo * 0.75 + halo) * bordes * (0.4 + 0.6 * uEnergia));
            }`
    }));
    onda.frustumCulled = false;
    escena.add(onda);

    // ---------- Lectura de la música ----------
    const frecuencias = new Uint8Array(1024);
    const muestras = new Float32Array(2048);
    const niveles = new Float32Array(BANDAS);
    const alturasOnda = new Float32Array(PUNTOS_ONDA);
    let energia = 0, graves = 0, maximo = 0.6, cabeza = 0, avance = 0;

    function leerMusica(dt, tiempo) {
        const a = window.AnalizadorAda;
        const suena = Boolean(a && a.sonando());
        let objetivoGraves = 0;

        if (suena) {
            a.leerFrecuencias(frecuencias);
            a.leerOnda(muestras);
            // Bandas logarítmicas (40 Hz a 12 kHz), como percibe el oído
            const hzPorCasilla = a.frecuenciaMuestreo() / 2048;
            let pico = 0;
            for (let b = 0; b < BANDAS; b++) {
                const desde = 40 * Math.pow(300, b / BANDAS) / hzPorCasilla;
                const hasta = 40 * Math.pow(300, (b + 1) / BANDAS) / hzPorCasilla;
                const i0 = Math.floor(desde), i1 = Math.max(i0 + 1, Math.ceil(hasta));
                let suma = 0;
                for (let i = i0; i < i1; i++) suma += frecuencias[Math.min(i, 1023)];
                // Los agudos tienen menos energía: se compensan para que los lados también se muevan
                const v = Math.pow(suma / (i1 - i0) / 255, 2.2) * (0.7 + 0.9 * b / BANDAS);
                niveles[b] = v;
                pico = Math.max(pico, v);
            }
            // Ganancia automática: canciones grabadas bajo también llenan la escena
            maximo = Math.max(pico, maximo - dt * 0.06, 0.25);
            for (let b = 0; b < BANDAS; b++) niveles[b] /= maximo;
            for (let b = 0; b < 8; b++) objetivoGraves += niveles[b] / 8;
        } else {
            for (let b = 0; b < BANDAS; b++) niveles[b] *= Math.exp(-dt * 5);
        }

        energia += ((suena ? 1 : 0) - energia) * (1 - Math.exp(-dt * 2.5));
        // Los graves suben rápido y bajan lento: se siente como un golpe
        graves += (objetivoGraves - graves) * (1 - Math.exp(-dt * (objetivoGraves > graves ? 22 : 5)));

        // Osciloscopio: parte en un cruce por cero para que la onda no salte de lado a lado
        let inicio = 0;
        if (suena) {
            for (let i = 1; i < 700; i++) {
                if (muestras[i - 1] < 0 && muestras[i] >= 0) { inicio = i; break; }
            }
        }
        for (let i = 0; i < PUNTOS_ONDA; i++) {
            const x = i / (PUNTOS_ONDA - 1);
            const reposo = Math.sin(x * 17 + tiempo * 1.1) * Math.sin(x * 5 - tiempo * 0.5) * 0.035;
            let real = 0;
            if (suena) {
                const j = inicio + i * 4;
                real = (muestras[j] + muestras[j + 1] + muestras[j + 2] + muestras[j + 3]) / 4 * 0.3;
            }
            const y = (reposo * (1 - energia) + real * energia) * Math.sin(Math.PI * x);
            alturasOnda[i] += (y - alturasOnda[i]) * (1 - Math.exp(-dt * 30));
            cinta[i * 6 + 1] = cinta[i * 6 + 4] = alturasOnda[i];
        }
        atributoOnda.needsUpdate = true;

        // Nueva línea del terreno; entre una y otra todo se desliza de forma continua
        avance += dt * LINEAS_POR_SEGUNDO;
        while (avance >= 1) {
            avance -= 1;
            cabeza = (cabeza + 1) % FILAS;
            for (let b = 0; b < BANDAS; b++) {
                const v = (niveles[Math.max(b - 1, 0)] + niveles[b] * 2 + niveles[Math.min(b + 1, BANDAS - 1)]) / 4;
                historial[cabeza * BANDAS + b] = Math.min(255, v * 255);
            }
            textura.needsUpdate = true;
        }

        uniformes.uTiempo.value = tiempo;
        uniformes.uGraves.value = graves;
        uniformes.uEnergia.value = energia;
        uniformesTerreno.uCabeza.value = cabeza;
        uniformesTerreno.uAvance.value = avance;
    }

    // ---------- Colores de la portada y pulso ----------
    const portada = document.querySelector(".portada"); // solo el reproductor grande
    let mediaGraves = 0, pulso = 0, inmersion = 0;

    function ambientar(dt) {
        const ambiente = window.AmbienteAda;
        const destino = (ambiente && ambiente.paleta()) || COLOR_ADA;
        const paso = 1 - Math.exp(-dt * 2.2);
        // Los uniformes apuntan a estos mismos arreglos: basta con modificarlos
        for (const nombre in COLOR) {
            for (let i = 0; i < 3; i++) COLOR[nombre][i] += (destino[nombre][i] - COLOR[nombre][i]) * paso;
        }
        // Modo inmersivo: más luz y el horizonte más abajo, para que el título quede despejado
        const destinoInmersion = ambiente && ambiente.inmersivo() ? 1 : 0;
        if (Math.abs(destinoInmersion - inmersion) > 0.001) {
            inmersion += (destinoInmersion - inmersion) * paso;
            uniformes.uIntensidad.value = 1 + inmersion * 0.45;
            apuntarCamara();
        }

        // La portada late cuando los graves superan su promedio: marca el golpe, no el volumen
        if (!portada) return;
        mediaGraves += (graves - mediaGraves) * (1 - Math.exp(-dt * 1.2));
        const golpe = Math.min(Math.max(graves - mediaGraves, 0) * 3, 1);
        pulso += (golpe - pulso) * (1 - Math.exp(-dt * (golpe > pulso ? 30 : 8)));
        portada.style.transform = pulso > 0.01 ? `scale(${(1 + pulso * 0.035).toFixed(4)})` : "";
    }

    // ---------- Tamaño, calidad y ciclo de dibujo ----------
    let calidad = Math.min(window.devicePixelRatio || 1, pantallaTactil ? 1.25 : 1.5);
    const horizonte = new THREE.Vector3();

    function ajustarTamano() {
        const ancho = window.innerWidth, alto = window.innerHeight;
        renderer.setPixelRatio(calidad);
        renderer.setSize(ancho, alto, false);
        camara.aspect = ancho / alto;
        // En pantallas verticales la cámara se acerca para que el terreno llene el ancho
        camara.position.set(0, 2.1, camara.aspect < 1 ? 6.2 : 7.4);
        camara.updateProjectionMatrix();
        uniformes.uAspecto.value = camara.aspect;
        apuntarCamara();
    }

    // Cuanto más arriba mira la cámara, más abajo queda el horizonte en la pantalla
    function apuntarCamara() {
        camara.lookAt(0, 0.9 + inmersion * 2.5, -8);
        camara.updateMatrixWorld();
        horizonte.set(0, -0.6, -20).project(camara);
        uniformes.uHorizonte.value = horizonte.y * 0.5 + 0.5;
    }

    let cuadro = 0, anterior = 0, tiempo = 8, lentos = 0;

    function dibujar(ahora) {
        cuadro = requestAnimationFrame(dibujar);
        const dtReal = (ahora - anterior) / 1000;
        // En reposo o en teléfonos bastan 30 cuadros por segundo: ahorra batería
        const suena = Boolean(window.AnalizadorAda && window.AnalizadorAda.sonando());
        if ((pantallaTactil || (!suena && energia < 0.02)) && dtReal < 0.03) return;
        anterior = ahora;
        const dt = Math.min(dtReal, 0.1);
        tiempo += dt;

        // Si el equipo no da abasto, baja la resolución del fondo en vez de trabar la página
        lentos = dtReal > 0.045 && dtReal < 0.5 ? lentos + 1 : Math.max(0, lentos - 0.5);
        if (lentos > 40 && calidad > 0.6) {
            calidad *= 0.75;
            lentos = 0;
            ajustarTamano();
        }

        leerMusica(dt, tiempo);
        ambientar(dt);
        renderer.render(escena, camara);
    }

    function detener() {
        cancelAnimationFrame(cuadro);
        cuadro = 0;
    }

    function actualizarEstado() {
        detener();
        if (document.hidden) return;
        // El modo inmersivo muestra el fondo en movimiento aunque esté pausado en el resto del sitio
        const inmersivo = Boolean(window.AmbienteAda && window.AmbienteAda.inmersivo());
        if ((fondoPausado() && !inmersivo) || movimientoReducido.matches) {
            if (portada) portada.style.transform = "";
            renderer.render(escena, camara); // imagen fija
            return;
        }
        anterior = performance.now();
        cuadro = requestAnimationFrame(dibujar);
    }

    ajustarTamano();
    leerMusica(0.001, tiempo);
    renderer.render(escena, camara);
    lienzo.classList.add("visible");

    window.addEventListener("resize", () => {
        ajustarTamano();
        if (!cuadro) renderer.render(escena, camara);
    });
    document.addEventListener("visibilitychange", actualizarEstado);
    document.addEventListener("ada:fondo", actualizarEstado); // botón del menú de usuario
    movimientoReducido.addEventListener("change", actualizarEstado);
    lienzo.addEventListener("webglcontextlost", (e) => { e.preventDefault(); detener(); });
    lienzo.addEventListener("webglcontextrestored", actualizarEstado);
    actualizarEstado();
}

iniciarFondo().catch((error) => {
    const lienzo = document.getElementById("fondo-musical");
    if (lienzo) lienzo.remove();
    console.warn("Fondo musical no disponible:", error);
});
