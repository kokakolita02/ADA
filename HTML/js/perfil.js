// Alpine.js de perfil.html: editar nombre y foto de perfil (PUT /api/perfil).
// La foto se recorta a un cuadrado de 256x256 en el navegador y se envía como JPEG
// en base64 (data URL), así pesa poco y el servidor solo valida y guarda.
const FOTO_LADO = 256;
const FOTO_MAX_CARACTERES = 200000; // mismo límite que el servidor
const FOTO_MAX_ARCHIVO = 10 * 1024 * 1024; // 10 MB antes de recortar

// Lee un archivo de imagen y devuelve un data URL JPEG cuadrado de 256x256
function recortarFoto(archivo) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(archivo);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            const lado = Math.min(img.naturalWidth, img.naturalHeight);
            const x = (img.naturalWidth - lado) / 2;
            const y = (img.naturalHeight - lado) / 2;
            const canvas = document.createElement("canvas");
            canvas.width = FOTO_LADO;
            canvas.height = FOTO_LADO;
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#1e123a"; // fondo para imágenes con transparencia
            ctx.fillRect(0, 0, FOTO_LADO, FOTO_LADO);
            ctx.drawImage(img, x, y, lado, lado, 0, 0, FOTO_LADO, FOTO_LADO);

            // Baja la calidad si hiciera falta para respetar el límite del servidor
            for (const calidad of [0.85, 0.7, 0.55]) {
                const dataUrl = canvas.toDataURL("image/jpeg", calidad);
                if (dataUrl.length <= FOTO_MAX_CARACTERES) return resolve(dataUrl);
            }
            reject(new Error("La imagen es demasiado compleja, prueba con otra."));
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error("No se pudo leer la imagen. Usa un archivo JPG, PNG o WebP."));
        };
        img.src = url;
    });
}

function perfilUsuario() {
    return {
        cargando: true,
        guardando: false,
        procesandoFoto: false,
        perfil: null,
        nombre: "",
        foto: "",
        fotoCambiada: false,
        error: "",
        errorNombre: "",
        exito: "",

        async init() {
            try {
                this.perfil = await apiFetch("/perfil");
                this.nombre = this.perfil.nombre;
                this.foto = this.perfil.foto || "";
            } catch (e) {
                this.error = "No se pudo cargar tu perfil: " + e.message;
            } finally {
                this.cargando = false;
            }
        },

        get inicial() {
            return (this.nombre.trim().charAt(0) || "?").toUpperCase();
        },

        get miembroDesde() {
            if (!this.perfil || !this.perfil.creadoEn) return "";
            return new Date(this.perfil.creadoEn).toLocaleDateString("es-CL", { year: "numeric", month: "long", day: "numeric" });
        },

        get hayCambios() {
            return Boolean(this.perfil) && (this.nombre.trim() !== this.perfil.nombre || this.fotoCambiada);
        },

        async elegirFoto(evento) {
            const archivo = evento.target.files && evento.target.files[0];
            evento.target.value = ""; // permite volver a elegir el mismo archivo
            if (!archivo) return;
            this.error = "";
            this.exito = "";
            if (!archivo.type.startsWith("image/")) {
                this.error = "El archivo elegido no es una imagen.";
                return;
            }
            if (archivo.size > FOTO_MAX_ARCHIVO) {
                this.error = "La imagen pesa más de 10 MB. Elige una más liviana.";
                return;
            }
            this.procesandoFoto = true;
            try {
                this.foto = await recortarFoto(archivo);
                this.fotoCambiada = true;
            } catch (e) {
                this.error = e.message;
            } finally {
                this.procesandoFoto = false;
            }
        },

        quitarFoto() {
            this.foto = "";
            this.fotoCambiada = true;
            this.exito = "";
        },

        descartar() {
            this.nombre = this.perfil.nombre;
            this.foto = this.perfil.foto || "";
            this.fotoCambiada = false;
            this.errorNombre = "";
            this.error = "";
        },

        async guardar() {
            this.error = "";
            this.exito = "";
            this.errorNombre = "";
            const nombre = this.nombre.trim();
            if (nombre.length < 2 || nombre.length > 60) {
                this.errorNombre = "El nombre debe tener entre 2 y 60 caracteres.";
                return;
            }
            if (!this.hayCambios) return;

            const cambios = {};
            if (nombre !== this.perfil.nombre) cambios.nombre = nombre;
            if (this.fotoCambiada) cambios.foto = this.foto;

            this.guardando = true;
            try {
                this.perfil = await apiFetch("/perfil", { method: "PUT", body: cambios });
                this.nombre = this.perfil.nombre;
                this.foto = this.perfil.foto || "";
                this.fotoCambiada = false;
                if (typeof actualizarNavPerfil === "function") actualizarNavPerfil(this.perfil);
                this.exito = "Perfil actualizado.";
            } catch (e) {
                this.error = e.message;
            } finally {
                this.guardando = false;
            }
        }
    };
}
