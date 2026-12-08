# ADA MUSIC — Aplicación web integrada con MongoDB y JWT

**Integrantes:** Nicolás Inostroza, Daniel Ramos y Jeremías Salcedo
**Proyecto:** ADA MUSIC, servicio de reproducción de música inspirado en Spotify, Apple Music y SoundCloud.

| | |
|---|---|
| URL pública | http://54.221.86.111 (redirige a `/html/index.html`) |
| Elastic IP | `54.221.86.111` |
| Repositorio | https://github.com/kokakolita02/ADA |

ADA MUSIC permite registrarse, iniciar sesión, explorar un catálogo de canciones, reproducirlas, marcarlas como favoritas y armar playlists personales. En la Tarea 3 las playlists y los favoritos dejaron de guardarse en el navegador y ahora se guardan en MongoDB a través de una API Express protegida con JWT. El catálogo musical viene de la **API pública de Deezer**: búsqueda en tiempo real, éxitos por género y la sección "Canciones seleccionadas por ADA Music", todo con fragmentos de 30 segundos.

## Arquitectura

```
Navegador (HTML + Bootstrap + Alpine.js + fetch)
   │  http://54.221.86.111                     │  JSONP (<script>)
   ▼                                           ▼
Nginx (puerto 80, público)              api.deezer.com  →  catálogo, portadas y previews MP3 (dzcdn.net)
   ├── /html, /css, /js, /image  →  archivos estáticos de /home/ubuntu/ADA/HTML
   └── /api/*                    →  proxy a http://127.0.0.1:3000
                                                        │
                                                        ▼
                                          Express (api/server.js), administrado por PM2
                                                        │  mongoose
                                                        ▼
                                          MongoDB (127.0.0.1:27017, sin acceso público)
```

- Express y MongoDB escuchan solo en `127.0.0.1`; desde Internet únicamente se llega a Nginx (puerto 80).
- El frontend llama a la API con rutas relativas (`/api/...`), así que siempre pasa por Nginx.
- Los secretos (`JWT_SECRET`, `MONGO_URI`) viven en `api/.env` en el servidor y nunca llegan al navegador ni al repositorio.

## Estructura del proyecto

```
ADA/
├── api/
│   ├── server.js          API Express: modelos, middleware JWT y rutas
│   ├── package.json       Dependencias: express, mongoose, bcryptjs, jsonwebtoken, dotenv
│   └── .env.example       Variables de entorno necesarias (sin valores)
├── deploy/
│   └── nginx-ada.conf     Configuración de Nginx usada en la instancia
└── HTML/
    ├── html/              Vistas: index (inicio/login/registro), menu, catalogo, reproductor, playlist, historial, perfil
    ├── js/
    │   ├── api.js             apiFetch(): agrega Authorization: Bearer <token> y maneja los 401
    │   ├── app.js             Alpine.js para registro e inicio de sesión
    │   ├── navbar.js          Exige sesión, valida el token con /api/perfil, muestra nombre/foto y "Mi perfil"
    │   ├── analizador.js      Web Audio API: frecuencias y forma de onda de la canción que suena
    │   ├── fondo-musical.js   Fondo 3D con Three.js que reacciona a la música
    │   ├── ambiente.js        Colores según la portada y modo inmersivo
    │   ├── menu.js            "Escuchado recientemente" en el menú principal
    │   ├── deezer.js          Conexión con Deezer por JSONP, selección de ADA, artistas y objeto canción
    │   ├── explorador.js      Catálogo (Alpine.js): selección de ADA, búsqueda, géneros, artistas y "agregar a playlist"
    │   ├── reproductor.js     Reproductor: cola, repetir, volumen, barra espaciadora, favoritos, historial
    │   │                      y estado compartido entre páginas (la música sigue al navegar)
    │   ├── mini-reproductor.js Barra inferior de reproducción para menú, playlists, historial y perfil
    │   ├── playlist.js        CRUD de playlists: crear, renombrar, reordenar, agregar desde Deezer
    │   └── perfil.js          Alpine.js de perfil.html: nombre y foto (recortada a 256x256 en el navegador)
    ├── css/               catalogo, menu, playlist, reproductor, index, mini-reproductor y tema (estilo común a todas las páginas)
    └── image/
```

## Vistas

- **Inicio / Iniciar sesión / Registrarse** (`index.html`): Alpine.js cambia entre las tres sin recargar. Muestra estados de carga, éxito y error.
- **Menú principal** (`menu.html`): los "Artistas destacados" abren el catálogo con sus canciones más escuchadas en Deezer.
- **Escuchado recientemente:** el menú principal muestra las últimas 6 canciones del historial del usuario (`GET /api/historial?limite=6`) y se pueden reproducir desde ahí.
- **Catálogo** (`catalogo.html`): sección "Canciones seleccionadas por ADA Music", buscador en tiempo real sobre Deezer, éxitos por género, lo más escuchado de un artista, reproductor flotante con mini barra y botón para agregar o quitar cada canción de cualquier playlist.
- **Reproductor** (`reproductor.html`), **Playlists** (`playlist.html`: crear, renombrar, cambiar descripción, reordenar con flechas, eliminar y agregar canciones buscando en Deezer) e **Historial** (`historial.html`, desde MongoDB).
- **Mi perfil** (`perfil.html`, desde el menú del usuario): cambiar el nombre y subir o quitar una foto de perfil. La foto y la inicial se ven junto al nombre en todas las páginas.
- **La música sigue al cambiar de página:** menú, playlists, historial y perfil tienen una barra de reproducción inferior. El estado (cola, canción, segundo y si estaba sonando) se guarda en `sessionStorage` y la página siguiente lo retoma; hay una pausa breve mientras carga la nueva página. Si el navegador bloquea la reproducción automática, la canción queda lista en pausa.
- **Reproductor:** anterior/siguiente, barra de progreso, repetir (toda la lista → esta canción → desactivado), volumen y silencio (se recuerdan entre visitas), favorito y **barra espaciadora** para reproducir o pausar (no actúa mientras se escribe en un campo).
- Todas las vistas internas exigen sesión: sin token se redirige al login, y si la API responde 401 (token vencido o inválido) se borra la sesión y se muestra "Tu sesión expiró".
- El diseño usa Bootstrap y se adapta a pantallas pequeñas.

## Rutas de la API

### Públicas

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| POST | `/api/registro` | `{ nombre, usuario, password }` | 201 usuario creado · 400 datos inválidos · 409 usuario ya existe |
| POST | `/api/login` | `{ usuario, password }` | 200 `{ token, usuario }` · 400 campos vacíos · 401 credenciales incorrectas |

### Protegidas (requieren `Authorization: Bearer <token>`)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/perfil` | Datos del usuario autenticado (sin hash de contraseña), incluida la foto |
| PUT | `/api/perfil` | Cambia `{ nombre?, foto? }` del usuario autenticado. Nombre de 2 a 60 caracteres; foto como data URL JPG/PNG/WebP de hasta ~150 KB, o `""` para quitarla |
| GET | `/api/playlists` | Playlists del usuario autenticado |
| POST | `/api/playlists` | Crea una playlist `{ nombre, descripcion?, canciones? }` |
| PUT | `/api/playlists/:id` | Modifica nombre, descripción o canciones (orden incluido) de una playlist propia. El nombre no puede repetirse y "Favoritos" no se puede renombrar |
| DELETE | `/api/playlists/:id` | Elimina una playlist propia |
| GET | `/api/playlists/favoritos` | Playlist de favoritos del usuario (se crea si no existe) |
| GET | `/api/historial?limite=50` | Últimas canciones escuchadas (la más reciente primero, máximo 100) |
| POST | `/api/historial` | Registra una reproducción `{ cancion }`; si ya estaba, actualiza fecha y contador |
| DELETE | `/api/historial/:cancionId` | Quita una canción del historial |
| DELETE | `/api/historial` | Borra todo el historial del usuario |

Las canciones que llegan a `POST/PUT /api/playlists` y `POST /api/historial` se validan en el servidor: ID de Deezer entero positivo, título y artista obligatorios, URLs solo `https://`, máximo 300 canciones por playlist y sin repetidas. Se descarta cualquier campo extra.

Si el token falta, es inválido o venció, todas responden **401**. La autorización se comprueba en el servidor: las consultas filtran siempre por `usuarioId` = id del token, por lo que una playlist de otro usuario responde **404** ("no encontrada o no tienes permiso") y nunca se devuelve ni se modifica.

## Colecciones de MongoDB

**`usuarios`**

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `nombre` | String | |
| `usuario` | String | único, en minúsculas |
| `passwordHash` | String | hash bcrypt (10 rondas); nunca se devuelve |
| `foto` | String | foto de perfil como data URL (256x256, JPEG); `""` si no tiene |
| `creadoEn` | Date | |

**`playlists`**

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `usuarioId` | ObjectId | referencia al dueño (`usuarios._id`) |
| `nombre` | String | mínimo 3 caracteres, único por usuario |
| `descripcion` | String | |
| `canciones` | [Canción] | objetos de canción de Deezer (ver abajo) |
| `tipo` | String | `normal` o `favoritos` (una de favoritos por usuario) |
| `creadaEn` | Date | |

**`historial`** (una entrada por usuario y canción; índice único `{ usuarioId, cancion.id }`)

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `usuarioId` | ObjectId | dueño (`usuarios._id`) |
| `cancion` | Canción | objeto de canción de Deezer |
| `reproducciones` | Number | cuántas veces se escuchó |
| `reproducidaEn` | Date | última reproducción |

## Integración con Deezer

**CORS:** `api.deezer.com` no envía cabeceras CORS, por lo que `fetch()` desde el navegador queda bloqueado. `HTML/js/deezer.js` usa **JSONP**: agrega un `<script src="https://api.deezer.com/...?output=jsonp&callback=adaDeezer_N">` y Deezer responde llamando a esa función. Cada llamada tiene un límite de 10 segundos y limpia el `<script>` y la función global al terminar. Los MP3 de los previews se reproducen con `<audio>`, que no necesita CORS.

**Endpoints usados:** `/track/{id}` (selección de ADA y renovación de previews), `/search?q=` (buscador), `/chart/{genero}/tracks` (éxitos, `0` = todos) y `/genre` (lista de géneros).

**Canciones seleccionadas por ADA Music:** son las 15 canciones del catálogo original. Ya no hay MP3 ni datos locales: `SELECCION_ADA` en `deezer.js` guarda sus IDs de Deezer, verificados uno por uno, y al abrir el catálogo se piden a `/track/{id}`. Así tienen exactamente la misma estructura que cualquier otro resultado. "Fuji" se usa en su versión en vivo (MTV Unplugged), porque la de estudio no está en Deezer.

**Objeto canción** (el mismo en el catálogo, el reproductor, las playlists, favoritos y el historial):

```js
{
  id: 889550902,                 // ID de Deezer: identifica la canción en toda la app
  titulo: "Bichiyal",
  artista: "Bad Bunny",
  album: "YHLQMDLG",
  portada: "https://cdn-images.dzcdn.net/.../250x250-....jpg",   // cover_medium
  portadaGrande: "https://cdn-images.dzcdn.net/.../500x500-....jpg", // cover_big
  preview: "https://cdnt-preview.dzcdn.net/....mp3?hdnea=exp=..."   // MP3 de 30 s
}
```

- Se compara siempre por `id`, nunca por posición, así que agregar, quitar, marcar favorito o evitar duplicados funciona igual venga de donde venga la canción.
- El enlace `preview` de Deezer **vence a los ~15 minutos** (`exp=` en la URL). Se guarda igual, pero antes de reproducir `asegurarPreview()` revisa si está vencido y, si lo está, pide uno nuevo a `/track/{id}`. Si el audio falla mientras suena, se renueva y se reintenta una vez.
- Las playlists antiguas que guardaban índices del catálogo local (0–14) se convierten automáticamente al iniciar la API (`migrarPlaylistsAntiguas`), y el frontend completa con Deezer la portada que les falta.
- El historial se registra cuando la canción realmente empieza a sonar (evento `playing`), una sola vez por cada carga, y el servidor mantiene una entrada por canción.

## Fondo musical con Three.js

El fondo de todas las páginas es una escena de Three.js que se mueve con el sonido real de la canción, no con una animación grabada:

```
<audio> (preview)  →  AnalyserNode (FFT de 2048)  →  GainNode (volumen)  →  parlantes
                              │
                              └→  fondo-musical.js: 64 bandas de frecuencia + forma de onda  →  Three.js
```

- **Terreno de frecuencias:** cada línea es el espectro de un instante; la más cercana es el presente y las demás se alejan. Los graves van al centro y los agudos a los lados, en escala logarítmica (40 Hz a 12 kHz).
- **Osciloscopio:** la onda del horizonte es la forma de onda del audio. Sin música queda un oscilador suave en reposo.
- **Colores según la portada:** `ambiente.js` reduce la portada a 40x40 píxeles en un `<canvas>`, busca el tono dominante y tiñe la escena y el reproductor con un brillo equivalente, para que el texto se lea igual con cualquier álbum. Con portadas en blanco y negro, o en pausa, quedan los morados de ADA.
- **Portada que late:** crece hasta un 3,5 % cuando los graves superan su promedio reciente.
- **Modo inmersivo:** el botón de la esquina del reproductor deja solo la portada, el título y el fondo, a pantalla completa si el navegador lo permite. Los controles se esconden a los 3 segundos y vuelven al mover el mouse o tocar. Se sale con Esc o con el mismo botón.
- **CORS:** los MP3 vienen de otro dominio. Se cargan con `crossOrigin = "anonymous"` y el servidor de audio responde `Access-Control-Allow-Origin: *`; sin eso el navegador no permite leer las frecuencias.
- **Reproducción automática:** los navegadores suspenden Web Audio hasta que la persona interactúa. El audio se conecta al analizador solo cuando el contexto está activo, para que la música nunca quede muda al cambiar de página.
- **Rendimiento y accesibilidad:** 30 cuadros por segundo en teléfonos y en reposo, se detiene con la pestaña oculta, baja la resolución si el equipo es lento, respeta "reducir movimiento" del sistema y se puede pausar desde el menú de usuario. Si no hay WebGL o no carga Three.js, queda un degradado y el sitio funciona igual.

## Flujo de JWT

1. El usuario se registra (`POST /api/registro`). La contraseña se guarda como hash bcrypt y se crea su playlist "Favoritos".
2. Inicia sesión (`POST /api/login`). El servidor compara la contraseña con el hash y, si coincide, firma un JWT con `JWT_SECRET` que contiene `{ id, usuario, nombre }` y **vence en 2 horas**.
3. El frontend guarda el token en `localStorage` y `api.js` lo envía en cada solicitud protegida como `Authorization: Bearer <token>`.
4. El middleware `verificarToken` valida firma y vencimiento con `jwt.verify`. Si falla responde 401; si es válido deja `req.usuario` disponible para filtrar los datos por usuario.
5. Ante un 401 el frontend borra la sesión y vuelve al login. "Cerrar sesión" también borra el token.

## Variables de entorno

Se definen en `api/.env` en el servidor (ver `api/.env.example`). El archivo está en `.gitignore`.

| Variable | Uso |
|---|---|
| `PORT` | Puerto de Express (3000) |
| `MONGO_URI` | Cadena de conexión a MongoDB local |
| `JWT_SECRET` | Clave de firma de los JWT |

Si falta `JWT_SECRET` o `MONGO_URI`, la API no arranca y lo indica en el log.

## Ejecución y despliegue

### Primera instalación en la instancia (Ubuntu)

```bash
git clone https://github.com/kokakolita02/ADA.git ~/ADA
cd ~/ADA/api
cp .env.example .env && nano .env      # completar valores
chmod 600 .env
npm ci --omit=dev
pm2 start server.js --name ada-api
sudo env PATH=$PATH:$(dirname $(which node)) $(which pm2) startup systemd -u ubuntu --hp /home/ubuntu
pm2 save                                # guarda los procesos que PM2 levanta al arrancar

chmod 711 /home/ubuntu                  # Nginx puede atravesar la carpeta sin listarla
sudo cp ~/ADA/deploy/nginx-ada.conf /etc/nginx/sites-available/ada
sudo ln -sf /etc/nginx/sites-available/ada /etc/nginx/sites-enabled/ada
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

### Actualizar después de un cambio en GitHub

```bash
cd ~/ADA && git pull
cd api && npm ci --omit=dev     # solo si cambió package.json
pm2 restart ada-api
```

Los cambios en `HTML/` se ven de inmediato porque Nginx sirve directamente el repositorio. Nginx envía `Cache-Control: no-cache` para `.html`, `.js` y `.css`, así el navegador siempre revisa si hay una versión nueva. Además, las páginas cargan los JS y CSS con `?v=AAAAMMDD`; al cambiar esos archivos conviene subir ese número para que los navegadores que ya tenían una copia en caché la descarguen de nuevo.

Si cambia `deploy/nginx-ada.conf`, hay que volver a copiarlo:

```bash
sudo cp ~/ADA/deploy/nginx-ada.conf /etc/nginx/sites-available/ada && sudo nginx -t && sudo systemctl reload nginx
```

### Administrar la API con PM2

| Acción | Comando |
|---|---|
| Ver estado | `pm2 list` |
| Iniciar | `cd ~/ADA/api && pm2 start server.js --name ada-api` |
| Detener | `pm2 stop ada-api` |
| Reiniciar | `pm2 restart ada-api` |
| Ver logs | `pm2 logs ada-api` |
| Guardar lista de procesos | `pm2 save` |

### Arranque automático al reiniciar la instancia

En AWS Academy la instancia se apaga al terminar el laboratorio. Para que el sitio funcione solo al volver a encenderla, MongoDB, Nginx y PM2 están habilitados como servicios de systemd. `pm2 startup` crea el servicio `pm2-ubuntu`, que al arrancar levanta los procesos guardados con `pm2 save`.

```bash
systemctl is-enabled mongod nginx pm2-ubuntu   # los tres deben decir "enabled"
```

Prueba: reiniciar la instancia (`sudo reboot` o desde la consola de AWS), esperar un par de minutos y abrir http://54.221.86.111 sin entrar por SSH. Después de un `pm2 start` o `pm2 delete` hay que volver a ejecutar `pm2 save`.

## Pruebas

Las pruebas con `curl` se pueden ejecutar desde cualquier equipo contra la URL pública (pasan por Nginx).

```bash
URL=http://54.221.86.111
```

**1. Registro e inicio de sesión con datos válidos e inválidos**
```bash
curl -i -X POST $URL/api/registro -H "Content-Type: application/json" -d '{"nombre":"Prueba","usuario":"prueba1","password":"clave123"}'   # 201
curl -i -X POST $URL/api/registro -H "Content-Type: application/json" -d '{"nombre":"x","usuario":"a","password":"1"}'                  # 400
curl -i -X POST $URL/api/registro -H "Content-Type: application/json" -d '{"nombre":"Prueba","usuario":"prueba1","password":"clave123"}'   # 409 (repetido)
curl -i -X POST $URL/api/login    -H "Content-Type: application/json" -d '{"usuario":"prueba1","password":"incorrecta"}'                  # 401
curl -i -X POST $URL/api/login    -H "Content-Type: application/json" -d '{"usuario":"prueba1","password":"clave123"}'                    # 200 + token
TOKEN=<pegar el token recibido>
```

**2. Las rutas internas rechazan solicitudes sin JWT**
```bash
curl -i $URL/api/perfil                      # 401
curl -i $URL/api/playlists                   # 401
curl -i $URL/api/playlists/favoritos         # 401
curl -i -X POST $URL/api/playlists -H "Content-Type: application/json" -d '{"nombre":"Sin token"}'   # 401
```

**3. Un token inválido o vencido no permite acceder**
```bash
curl -i $URL/api/perfil -H "Authorization: Bearer abc.def.ghi"      # 401 inválido
# Token vencido: en el servidor se firma uno que vence en 1 segundo
cd ~/ADA/api && EXP=$(node -e "require('dotenv').config({quiet:true});console.log(require('jsonwebtoken').sign({id:'000000000000000000000000'},process.env.JWT_SECRET,{expiresIn:'1s'}))")
sleep 2 && curl -i http://127.0.0.1:3000/api/perfil -H "Authorization: Bearer $EXP"            # 401 expirado
```

**4. Un usuario no puede acceder a datos privados de otro**
```bash
curl -s $URL/api/playlists -H "Authorization: Bearer $TOKEN"      # anotar el _id de una playlist
# Registrar e iniciar sesión con un segundo usuario (prueba2) y guardar su token en TOKEN2
curl -i $URL/api/playlists -H "Authorization: Bearer $TOKEN2"                                                   # no aparecen las de prueba1
curl -i -X PUT    $URL/api/playlists/<_id de prueba1> -H "Authorization: Bearer $TOKEN2" -H "Content-Type: application/json" -d '{"nombre":"Hackeada"}'   # 404
curl -i -X DELETE $URL/api/playlists/<_id de prueba1> -H "Authorization: Bearer $TOKEN2"                        # 404
```

**5. Los datos persisten después de reiniciar la API**
```bash
pm2 restart ada-api        # en el servidor
curl -s $URL/api/playlists -H "Authorization: Bearer $TOKEN"     # las playlists siguen ahí
```

**6. El frontend publicado se comunica con la API mediante Nginx**
Abrir http://54.221.86.111, registrarse, iniciar sesión, crear una playlist, agregar y quitar canciones y marcar un favorito en el Catálogo. En las herramientas de desarrollo (pestaña Red) las solicitudes van a `http://54.221.86.111/api/...` con la cabecera `Authorization: Bearer ...`.

### Resultados (02-12-2026)

| # | Prueba | Resultado |
|---|---|---|
| 1 | Registro con datos inválidos / login con campos vacíos | ✅ 400 con mensaje claro |
| 1 | Registro, login válido y login con clave incorrecta desde la interfaz | ✅ mensajes de éxito y error correctos |
| 2 | `/api/perfil`, `/api/playlists`, `/api/playlists/favoritos` sin token | ✅ 401 "Acceso denegado. Token no proporcionado." |
| 3 | Token inválido (`Bearer abc.def.ghi`) | ✅ 401 "Token inválido o expirado." |
| 3 | Token vencido (firmado con `expiresIn: '1s'`) | ✅ 401 |
| 4 | Segundo usuario no ve las playlists del primero | ✅ B solo ve su playlist "Favoritos" |
| 4 | PUT/DELETE sobre una playlist de otro usuario | ✅ 404 en ambos; la playlist de A no se modifica |
| 2 | `GET`, `POST` y `DELETE /api/historial` sin token, y `GET` con token inválido | ✅ 401 |
| 5 | Historial: volver a escuchar una canción | ✅ una sola entrada, aumenta el contador |
| 6 | Perfil: cambiar nombre y foto; nombre de 1 letra y foto SVG | ✅ se guardan; los inválidos se rechazan con mensaje claro |
| 5 | Persistencia tras `pm2 restart ada-api` | ✅ las playlists y favoritos se mantienen |
| 6 | Flujo completo desde la URL pública | ✅ registro, login, playlists y favoritos funcionando a través de Nginx |
| — | Vista interna sin sesión (`/html/playlist.html`) | ✅ redirige al login |
| — | `/.git/config` y `/api/.env` desde la web | ✅ 404, no se exponen |

## Tecnologías

HTML, CSS, Bootstrap 5, Font Awesome, Alpine.js 3, Three.js, Web Audio API, API pública de Deezer (JSONP), Node.js, Express 5, Mongoose, MongoDB, bcryptjs, jsonwebtoken, dotenv, Nginx, PM2, AWS EC2. Se usaron Gemini, ChatGPT y Claude para generar los logos del servicio ficticio y como apoyo de aprendizaje; el código se escribió en VS Code.

## Historial de entregas

- **Tarea 1:** sitio estático con Bootstrap desplegado en AWS con Nginx.
- **Tarea 2:** Alpine.js, catálogo cargado con `fetch` desde `canciones.json`, buscador, formulario de sugerencias y datos en `localStorage`.
- **Tarea 3:** API Express + MongoDB, registro e inicio de sesión con contraseñas hasheadas, JWT en todas las rutas internas, playlists y favoritos persistentes por usuario, despliegue con Nginx y PM2.
- **Integración con Deezer:** catálogo desde la API de Deezer (búsqueda, éxitos por género y "Canciones seleccionadas por ADA Music"), objeto de canción único para playlists, favoritos e historial, e historial persistente en MongoDB.
- **Mejoras:** la música sigue al cambiar de página, repetir, volumen y barra espaciadora, editar y reordenar playlists, artistas destacados enlazados a Deezer, perfil con nombre y foto, arranque automático con `pm2 startup`. Se quitaron `admin.html`, el formulario de sugerencias (ahora se puede buscar en todo Deezer) y una imagen sin uso.
- **Fondo musical y rediseño:** fondo 3D con Three.js reactivo a la música, y un estilo común (tipografía, tarjetas, botones y formularios) con los mismos colores y estructura.
- **Detalles visuales:** colores según la portada, modo inmersivo, portada que late con los graves, siluetas de carga, carátulas de playlist en mosaico y "Escuchado recientemente".

## Limitaciones conocidas

- Deezer solo entrega fragmentos de 30 segundos (`preview`), no canciones completas.
- Si Deezer no responde, el catálogo muestra un error con botón "Reintentar"; las playlists y el historial se siguen viendo porque guardan título, artista y portada.
- Al cambiar de página hay una pausa breve mientras carga la nueva (es un sitio de varias páginas, no una SPA). Algunos navegadores bloquean la reproducción automática: en ese caso la canción queda en pausa en el mismo segundo y basta con tocar ▶.
- El sitio se sirve por HTTP (sin certificado TLS).
- Se necesita Internet para cargar Bootstrap, Font Awesome, Alpine.js, Three.js, la tipografía y la API de Deezer.
