# ADA MUSIC — Aplicación web integrada con MongoDB y JWT

**Integrantes:** Nicolás Inostroza, Daniel Ramos y Jeremías Salcedo
**Proyecto:** ADA MUSIC, servicio de reproducción de música inspirado en Spotify, Apple Music y SoundCloud.

| | |
|---|---|
| URL pública | http://54.221.86.111 (redirige a `/html/index.html`) |
| Elastic IP | `54.221.86.111` |
| Repositorio | https://github.com/kokakolita02/ADA |

ADA MUSIC permite registrarse, iniciar sesión, explorar un catálogo de canciones, reproducirlas, marcarlas como favoritas y armar playlists personales. En la Tarea 3 las playlists y los favoritos dejaron de guardarse en el navegador y ahora se guardan en MongoDB a través de una API Express protegida con JWT.

## Arquitectura

```
Navegador (HTML + Bootstrap + Alpine.js + fetch)
        │  http://54.221.86.111
        ▼
Nginx (puerto 80, público)
   ├── /html, /css, /js, /image, /music, /json  →  archivos estáticos de /home/ubuntu/ADA/HTML
   └── /api/*                                   →  proxy a http://127.0.0.1:3000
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
    ├── html/              Vistas: index (inicio/login/registro), menu, catalogo, reproductor, playlist, historial
    ├── js/
    │   ├── api.js         apiFetch(): agrega Authorization: Bearer <token> y maneja los 401
    │   ├── app.js         Alpine.js para registro e inicio de sesión
    │   ├── navbar.js      Exige sesión y valida el token con /api/perfil
    │   ├── playlist.js    CRUD de playlists contra /api/playlists
    │   ├── reproductor.js Reproductor y favoritos contra /api/playlists/favoritos
    │   ├── explorador.js  Catálogo con buscador (Alpine.js)
    │   └── catalogo.js    Lista de canciones usada por el reproductor y las playlists
    ├── json/canciones.json Catálogo de 15 canciones
    ├── css/  image/  music/
```

## Vistas

- **Inicio / Iniciar sesión / Registrarse** (`index.html`): Alpine.js cambia entre las tres sin recargar. Muestra estados de carga, éxito y error.
- **Menú principal** (`menu.html`), **Catálogo** con buscador y reproductor (`catalogo.html`), **Reproductor** (`reproductor.html`), **Playlists** (`playlist.html`) e **Historial** (`historial.html`).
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
| GET | `/api/perfil` | Datos del usuario autenticado (sin hash de contraseña) |
| GET | `/api/playlists` | Playlists del usuario autenticado |
| POST | `/api/playlists` | Crea una playlist `{ nombre, descripcion?, canciones? }` |
| PUT | `/api/playlists/:id` | Modifica nombre, descripción o canciones de una playlist propia |
| DELETE | `/api/playlists/:id` | Elimina una playlist propia |
| GET | `/api/playlists/favoritos` | Playlist de favoritos del usuario (se crea si no existe) |

Si el token falta, es inválido o venció, todas responden **401**. La autorización se comprueba en el servidor: las consultas filtran siempre por `usuarioId` = id del token, por lo que una playlist de otro usuario responde **404** ("no encontrada o no tienes permiso") y nunca se devuelve ni se modifica.

## Colecciones de MongoDB

**`usuarios`**

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `nombre` | String | |
| `usuario` | String | único, en minúsculas |
| `passwordHash` | String | hash bcrypt (10 rondas); nunca se devuelve |
| `creadoEn` | Date | |

**`playlists`**

| Campo | Tipo | Notas |
|---|---|---|
| `_id` | ObjectId | |
| `usuarioId` | ObjectId | referencia al dueño (`usuarios._id`) |
| `nombre` | String | mínimo 3 caracteres, único por usuario |
| `descripcion` | String | |
| `canciones` | [Number] | índices del catálogo |
| `tipo` | String | `normal` o `favoritos` (una de favoritos por usuario) |
| `creadaEn` | Date | |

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
pm2 save                                # pm2 startup para iniciar con el sistema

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

Los cambios en `HTML/` se ven de inmediato porque Nginx sirve directamente el repositorio.

### Administrar la API con PM2

| Acción | Comando |
|---|---|
| Ver estado | `pm2 list` |
| Iniciar | `cd ~/ADA/api && pm2 start server.js --name ada-api` |
| Detener | `pm2 stop ada-api` |
| Reiniciar | `pm2 restart ada-api` |
| Ver logs | `pm2 logs ada-api` |
| Guardar lista de procesos | `pm2 save` |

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
| 5 | Persistencia tras `pm2 restart ada-api` | ✅ las playlists y favoritos se mantienen |
| 6 | Flujo completo desde la URL pública | ✅ registro, login, playlists y favoritos funcionando a través de Nginx |
| — | Vista interna sin sesión (`/html/playlist.html`) | ✅ redirige al login |
| — | `/.git/config` y `/api/.env` desde la web | ✅ 404, no se exponen |

## Tecnologías

HTML, CSS, Bootstrap 5, Font Awesome, Alpine.js 3, Node.js, Express 5, Mongoose, MongoDB, bcryptjs, jsonwebtoken, dotenv, Nginx, PM2, AWS EC2. Se usaron Gemini, ChatGPT y Claude para generar los logos del servicio ficticio y como apoyo de aprendizaje; el código se escribió en VS Code.

## Historial de entregas

- **Tarea 1:** sitio estático con Bootstrap desplegado en AWS con Nginx.
- **Tarea 2:** Alpine.js, catálogo cargado con `fetch` desde `canciones.json`, buscador, formulario de sugerencias y datos en `localStorage`.
- **Tarea 3:** API Express + MongoDB, registro e inicio de sesión con contraseñas hasheadas, JWT en todas las rutas internas, playlists y favoritos persistentes por usuario, despliegue con Nginx y PM2.

## Limitaciones conocidas

- El historial de reproducción y las sugerencias de canciones siguen guardándose en `localStorage` (solo en ese navegador).
- El catálogo está en `canciones.json` y también en `catalogo.js`; si se agrega una canción hay que agregarla en ambos.
- El sitio se sirve por HTTP (sin certificado TLS).
- Se necesita Internet para cargar Bootstrap, Font Awesome y Alpine.js desde CDN.
