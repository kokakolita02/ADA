document.addEventListener('DOMContentLoaded', () => {
    const elementoNombre = document.getElementById('nombre-usuario-nav');

    // Si esta página no tiene el menú de usuario, no hacemos nada
    if (!elementoNombre) return;

    // Sin token no hay sesión: se manda al login
    if (!obtenerToken()) {
        cerrarSesion();
        return;
    }

    elementoNombre.textContent = localStorage.getItem('nombreUsuario') || localStorage.getItem('usuarioLogueado') || '';

    // Se valida el token contra la API protegida. Si venció o es inválido,
    // apiFetch recibe un 401 y cierra la sesión automáticamente.
    apiFetch('/perfil')
        .then((perfil) => {
            elementoNombre.textContent = perfil.nombre || perfil.usuario;
        })
        .catch((error) => console.error('No se pudo validar la sesión:', error));

    // Botón de cerrar sesión (si la página lo tiene)
    const btnCerrarSesion = document.getElementById('btn-cerrar-sesion');
    if (btnCerrarSesion) {
        btnCerrarSesion.addEventListener('click', (event) => {
            event.preventDefault();
            cerrarSesion();
        });
    }
});
