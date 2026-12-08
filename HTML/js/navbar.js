// Menú del usuario en las páginas internas: exige sesión, valida el token con la API,
// muestra nombre y foto de perfil y agrega el acceso a "Mi perfil".
const CLAVE_FOTO_PERFIL = 'fotoPerfil';

// Pinta el nombre y la foto (o la inicial si no tiene foto) en el botón del menú
function actualizarNavPerfil(perfil) {
    const elementoNombre = document.getElementById('nombre-usuario-nav');
    if (!elementoNombre || !perfil) return;

    const nombre = perfil.nombre || perfil.usuario || '';
    elementoNombre.textContent = nombre;

    let avatar = document.getElementById('avatar-nav');
    if (!avatar) {
        avatar = document.createElement('span');
        avatar.id = 'avatar-nav';
        avatar.setAttribute('aria-hidden', 'true');
        Object.assign(avatar.style, {
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: '26px', height: '26px', borderRadius: '50%', overflow: 'hidden',
            marginRight: '0.4rem', verticalAlign: 'middle', backgroundColor: '#3d2673',
            fontSize: '0.8rem', fontWeight: '700', color: '#ffffff'
        });
        elementoNombre.parentNode.insertBefore(avatar, elementoNombre);
    }

    avatar.textContent = '';
    if (perfil.foto) {
        const img = document.createElement('img');
        img.src = perfil.foto;
        img.alt = '';
        Object.assign(img.style, { width: '100%', height: '100%', objectFit: 'cover' });
        avatar.appendChild(img);
    } else {
        avatar.textContent = nombre.trim().charAt(0).toUpperCase() || '?';
    }

    try {
        localStorage.setItem('nombreUsuario', nombre);
        if (perfil.foto) localStorage.setItem(CLAVE_FOTO_PERFIL, perfil.foto);
        else localStorage.removeItem(CLAVE_FOTO_PERFIL);
    } catch (e) { /* sin espacio en localStorage: solo se pierde la caché */ }
}

// Agrega "Mi perfil" arriba de "Cerrar sesión"
function agregarEnlacePerfil() {
    const menu = document.querySelector('[aria-labelledby="userDropdown"]');
    if (!menu || menu.querySelector('a[href="perfil.html"]')) return;
    const enPerfil = window.location.pathname.endsWith('/perfil.html');
    const items = document.createElement('template');
    items.innerHTML = `
        <li><a class="dropdown-item${enPerfil ? ' active' : ''}" href="perfil.html">Mi perfil</a></li>
        <li><button type="button" class="dropdown-item" id="btnFondoAnimado"></button></li>
        <li><hr class="dropdown-divider"></li>`;
    menu.insertBefore(items.content, menu.firstChild);

    // Pausar o activar el fondo animado (fondo-musical.js escucha el evento ada:fondo)
    const btnFondo = document.getElementById('btnFondoAnimado');
    const pausado = () => localStorage.getItem('adaFondo') === 'pausado';
    const pintar = () => { btnFondo.textContent = pausado() ? 'Activar fondo animado' : 'Pausar fondo animado'; };
    btnFondo.addEventListener('click', () => {
        if (pausado()) localStorage.removeItem('adaFondo');
        else localStorage.setItem('adaFondo', 'pausado');
        pintar();
        document.dispatchEvent(new CustomEvent('ada:fondo'));
    });
    pintar();
}

document.addEventListener('DOMContentLoaded', () => {
    const elementoNombre = document.getElementById('nombre-usuario-nav');

    // Si esta página no tiene el menú de usuario, no hacemos nada
    if (!elementoNombre) return;

    // Sin token no hay sesión: se manda al login
    if (!obtenerToken()) {
        cerrarSesion();
        return;
    }

    agregarEnlacePerfil();

    // Mientras responde la API se muestra lo guardado del último inicio de sesión
    actualizarNavPerfil({
        nombre: localStorage.getItem('nombreUsuario') || localStorage.getItem('usuarioLogueado') || '',
        foto: localStorage.getItem(CLAVE_FOTO_PERFIL) || ''
    });

    // Se valida el token contra la API protegida. Si venció o es inválido,
    // apiFetch recibe un 401 y cierra la sesión automáticamente.
    apiFetch('/perfil')
        .then(actualizarNavPerfil)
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
