function appAdaMusic() {
    return {
        vistaActual: 'inicio',
        nombreRegistro: '',
        usuario: '',
        password: '',
        cargando: false,
        mensajeError: '',
        mensajeExito: '',

        init() {
            const parametros = new URLSearchParams(window.location.search);
            const vista = parametros.get('vista');
            if (vista === 'login' || vista === 'registro') {
                this.vistaActual = vista;
            }
            if (parametros.get('sesion') === 'expirada') {
                this.mensajeError = 'Tu sesión expiró o no es válida. Inicia sesión nuevamente.';
            }
        },

        cambiarVista(nuevaVista) {
            this.vistaActual = nuevaVista;
            this.mensajeError = '';
            this.mensajeExito = '';
            this.password = '';
        },

        async registrarUsuario() {
            this.mensajeError = '';
            this.mensajeExito = '';
            this.cargando = true;

            try {
                const res = await fetch('/api/registro', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        nombre: this.nombreRegistro,
                        usuario: this.usuario,
                        password: this.password
                    })
                });
                const data = await res.json();

                if (!res.ok) {
                    this.mensajeError = data.mensaje || 'Error al registrar usuario.';
                    return;
                }

                this.mensajeExito = data.mensaje;
                this.password = '';
                setTimeout(() => {
                    this.vistaActual = 'login';
                    this.mensajeExito = 'Cuenta creada. Inicia sesión con tus credenciales.';
                }, 1200);
            } catch (error) {
                this.mensajeError = 'No se pudo conectar con la API.';
            } finally {
                this.cargando = false;
            }
        },

        async validarLogin() {
            this.mensajeError = '';
            this.mensajeExito = '';
            this.cargando = true;

            try {
                const res = await fetch('/api/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        usuario: this.usuario,
                        password: this.password
                    })
                });
                const data = await res.json();

                if (!res.ok) {
                    this.mensajeError = data.mensaje || 'Credenciales incorrectas.';
                    return;
                }

                localStorage.setItem('token', data.token);
                localStorage.setItem('usuarioLogueado', data.usuario.usuario);
                localStorage.setItem('nombreUsuario', data.usuario.nombre);
                // Datos de una sesión anterior (otra persona en este navegador) no se reutilizan
                localStorage.removeItem('fotoPerfil');
                sessionStorage.removeItem('adaReproduccion');
                this.mensajeExito = 'Acceso concedido. Redirigiendo...';

                setTimeout(() => {
                    window.location.href = "../html/menu.html";
                }, 600);
            } catch (error) {
                this.mensajeError = 'Hubo un problema al conectar con el servidor.';
            } finally {
                this.cargando = false;
            }
        }
    };
}
