require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || !process.env.MONGO_URI) {
  console.error('Faltan variables de entorno: JWT_SECRET y MONGO_URI son obligatorias (ver .env.example).');
  process.exit(1);
}

app.use(express.json({ limit: '512kb' }));

// 1. Conexión a MongoDB
mongoose.connect(process.env.MONGO_URI)
  .then(async () => {
    console.log('Conectado a MongoDB correctamente');
    await migrarPlaylistsAntiguas(Playlist);
  })
  .catch(err => console.error('Error conectando a MongoDB:', err));

// 2. Esquemas y Modelos
const usuarioSchema = new mongoose.Schema({
  nombre: { type: String, required: true, trim: true },
  usuario: { type: String, required: true, unique: true, trim: true, lowercase: true },
  passwordHash: { type: String, required: true },
  // Foto de perfil como data URL (el navegador la recorta a 256x256 antes de enviarla)
  foto: { type: String, default: '' },
  creadoEn: { type: Date, default: Date.now }
});

const FOTO_MAX_CARACTERES = 200000; // ~150 KB de imagen
const FOTO_VALIDA = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

// Canción de Deezer: el mismo objeto que usa el frontend (HTML/js/deezer.js)
const cancionSchema = new mongoose.Schema({
  id: { type: Number, required: true },          // ID de la canción en Deezer
  titulo: { type: String, required: true },
  artista: { type: String, required: true },
  album: { type: String, default: '' },
  portada: { type: String, default: '' },        // cover_medium
  portadaGrande: { type: String, default: '' },  // cover_big
  preview: { type: String, default: '' }         // MP3 de 30 s (el enlace vence; el frontend lo renueva)
}, { _id: false });

const playlistSchema = new mongoose.Schema({
  usuarioId: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true },
  nombre: { type: String, required: true, trim: true },
  descripcion: { type: String, default: '', trim: true },
  canciones: { type: [cancionSchema], default: [] },
  // 'favoritos' marca la playlist de favoritos del usuario (una por usuario)
  tipo: { type: String, enum: ['normal', 'favoritos'], default: 'normal' },
  creadaEn: { type: Date, default: Date.now }
});

// Una entrada por usuario y canción: al volver a escucharla se actualiza la fecha
const historialSchema = new mongoose.Schema({
  usuarioId: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true },
  cancion: { type: cancionSchema, required: true },
  reproducciones: { type: Number, min: 1 },
  reproducidaEn: { type: Date, required: true }
});
historialSchema.index({ usuarioId: 1, 'cancion.id': 1 }, { unique: true });
historialSchema.index({ usuarioId: 1, reproducidaEn: -1 });

// Validación de canciones recibidas desde el navegador: solo se guardan los campos conocidos
const MAX_CANCIONES = 300;
const URL_SEGURA = /^https:\/\/[^\s"'<>]+$/;

function textoLimpio(valor, maximo) {
  return typeof valor === 'string' ? valor.trim().slice(0, maximo) : '';
}

function urlLimpia(valor) {
  return typeof valor === 'string' && valor.length <= 600 && URL_SEGURA.test(valor) ? valor : '';
}

function limpiarCancion(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  const id = Number(c.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const titulo = textoLimpio(c.titulo, 200);
  const artista = textoLimpio(c.artista, 200);
  if (!titulo || !artista) return null;
  return {
    id,
    titulo,
    artista,
    album: textoLimpio(c.album, 200),
    portada: urlLimpia(c.portada),
    portadaGrande: urlLimpia(c.portadaGrande),
    preview: urlLimpia(c.preview)
  };
}

// Devuelve la lista validada y sin canciones repetidas, o null si algo no es válido
function limpiarCanciones(lista) {
  if (!Array.isArray(lista) || lista.length > MAX_CANCIONES) return null;
  const vistas = new Set();
  const limpias = [];
  for (const c of lista) {
    const limpia = limpiarCancion(c);
    if (!limpia) return null;
    if (!vistas.has(limpia.id)) {
      vistas.add(limpia.id);
      limpias.push(limpia);
    }
  }
  return limpias;
}

const Usuario = mongoose.model('Usuario', usuarioSchema);
const Playlist = mongoose.model('Playlist', playlistSchema);
const Historial = mongoose.model('Historial', historialSchema, 'historial');

// Antes de Deezer las playlists guardaban índices del catálogo local (0..14).
// Se convierten una sola vez a canciones de Deezer; el frontend completa portada y preview.
const CATALOGO_ANTIGUO = [
  { id: 3149529061, titulo: 'ME JALO', artista: 'Fuerza Regida' },
  { id: 889550902, titulo: 'Bichiyal', artista: 'Bad Bunny' },
  { id: 4208859922, titulo: 'BbY WOW', artista: 'KAROL G' },
  { id: 2496106401, titulo: 'MR. OCTOBER', artista: 'Bad Bunny' },
  { id: 4195166182, titulo: 'QUE LOUCURA (Remix)', artista: 'Dj Exe' },
  { id: 1541688132, titulo: 'CONTANDO OVEJAS', artista: 'Wos' },
  { id: 1392468602, titulo: 'Fuji En Vivo', artista: 'Luis Alberto Spinetta' },
  { id: 71195208, titulo: 'Los Libros de la Buena Memoria', artista: 'Invisible' },
  { id: 10410859, titulo: 'Cancion para los Días de la Vida', artista: 'Luis Alberto Spinetta' },
  { id: 446028252, titulo: 'Meat Grinder', artista: 'Madvillain' },
  { id: 446028402, titulo: 'Eye (feat. Stacy Epps)', artista: 'Madvillain' },
  { id: 2839623462, titulo: 'Grado #8', artista: 'Ober' },
  { id: 63565179, titulo: 'Love Me', artista: 'Lil Wayne' },
  { id: 3833312421, titulo: 'EN EL AIRE', artista: 'Baby Jey' },
  { id: 3281568071, titulo: 'Sol Mayor', artista: 'Pedropiedra' }
];

async function migrarPlaylistsAntiguas(Modelo) {
  try {
    // Se usa la colección directa para leer los números sin que Mongoose intente convertirlos
    const antiguas = await Modelo.collection.find({ canciones: { $type: 'number' } }).toArray();
    for (const p of antiguas) {
      const vistas = new Set();
      const canciones = [];
      for (const c of p.canciones) {
        const cancion = typeof c === 'number' ? CATALOGO_ANTIGUO[c] : c;
        if (cancion && !vistas.has(cancion.id)) {
          vistas.add(cancion.id);
          canciones.push({ album: '', portada: '', portadaGrande: '', preview: '', ...cancion });
        }
      }
      await Modelo.collection.updateOne({ _id: p._id }, { $set: { canciones } });
    }
    if (antiguas.length > 0) console.log(`Migradas ${antiguas.length} playlists al formato de Deezer.`);
  } catch (error) {
    console.error('Error migrando playlists antiguas:', error);
  }
}

// 3. Middleware de Autenticación JWT
function verificarToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ mensaje: 'Acceso denegado. Token no proporcionado.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.usuario = decoded; // { id, usuario, nombre }
    next();
  } catch (error) {
    return res.status(401).json({ mensaje: 'Token inválido o expirado.' });
  }
}

// ==========================================
// RUTAS PÚBLICAS (Registro e Inicio de Sesión)
// ==========================================

app.post('/api/registro', async (req, res) => {
  try {
    const { nombre, usuario, password } = req.body;

    if (!nombre || !usuario || !password) {
      return res.status(400).json({ mensaje: 'Todos los campos son obligatorios.' });
    }
    if (usuario.trim().length < 3 || password.length < 4) {
      return res.status(400).json({ mensaje: 'El usuario debe tener al menos 3 caracteres y la clave al menos 4.' });
    }

    const existe = await Usuario.findOne({ usuario: usuario.trim().toLowerCase() });
    if (existe) {
      return res.status(409).json({ mensaje: 'Ese nombre de usuario ya está registrado.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const nuevoUsuario = await Usuario.create({
      nombre: nombre.trim(),
      usuario: usuario.trim().toLowerCase(),
      passwordHash
    });

    // Crear la playlist de favoritos del usuario nuevo
    await Playlist.create({
      usuarioId: nuevoUsuario._id,
      nombre: 'Favoritos',
      descripcion: 'Tus canciones favoritas.',
      canciones: [],
      tipo: 'favoritos'
    });

    res.status(201).json({
      mensaje: 'Usuario registrado exitosamente. Ya puedes iniciar sesión.',
      usuario: { id: nuevoUsuario._id, nombre: nuevoUsuario.nombre, usuario: nuevoUsuario.usuario }
    });
  } catch (error) {
    console.error('Error en /api/registro:', error);
    res.status(500).json({ mensaje: 'Error interno al registrar usuario.' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { usuario, password } = req.body;

    if (!usuario || !password) {
      return res.status(400).json({ mensaje: 'Completa usuario y contraseña.' });
    }

    const encontrado = await Usuario.findOne({ usuario: usuario.trim().toLowerCase() });
    if (!encontrado) {
      return res.status(401).json({ mensaje: 'Usuario o contraseña incorrectos.' });
    }

    const claveValida = await bcrypt.compare(password, encontrado.passwordHash);
    if (!claveValida) {
      return res.status(401).json({ mensaje: 'Usuario o contraseña incorrectos.' });
    }

    const token = jwt.sign(
      { id: encontrado._id, usuario: encontrado.usuario, nombre: encontrado.nombre },
      JWT_SECRET,
      { expiresIn: '2h' }
    );

    res.json({
      mensaje: 'Inicio de sesión exitoso.',
      token,
      usuario: { id: encontrado._id, nombre: encontrado.nombre, usuario: encontrado.usuario }
    });
  } catch (error) {
    console.error('Error en /api/login:', error);
    res.status(500).json({ mensaje: 'Error interno al iniciar sesión.' });
  }
});

// ==========================================
// RUTAS PROTEGIDAS (Requieren JWT válido)
// ==========================================

app.get('/api/perfil', verificarToken, async (req, res) => {
  try {
    const user = await Usuario.findById(req.usuario.id).select('-passwordHash');
    if (!user) return res.status(404).json({ mensaje: 'Usuario no encontrado.' });
    res.json(user);
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al obtener perfil.' });
  }
});

// Editar el perfil propio: nombre y/o foto ('' para quitar la foto)
app.put('/api/perfil', verificarToken, async (req, res) => {
  try {
    const { nombre, foto } = req.body || {};
    const cambios = {};

    if (nombre !== undefined) {
      if (typeof nombre !== 'string' || nombre.trim().length < 2 || nombre.trim().length > 60) {
        return res.status(400).json({ mensaje: 'El nombre debe tener entre 2 y 60 caracteres.' });
      }
      cambios.nombre = nombre.trim();
    }

    if (foto !== undefined) {
      if (typeof foto !== 'string' || (foto !== '' && (foto.length > FOTO_MAX_CARACTERES || !FOTO_VALIDA.test(foto)))) {
        return res.status(400).json({ mensaje: 'La foto debe ser una imagen JPG, PNG o WebP de hasta 150 KB.' });
      }
      cambios.foto = foto;
    }

    if (Object.keys(cambios).length === 0) {
      return res.status(400).json({ mensaje: 'No hay cambios para guardar.' });
    }

    const user = await Usuario.findByIdAndUpdate(req.usuario.id, cambios, { returnDocument: 'after', runValidators: true })
      .select('-passwordHash');
    if (!user) return res.status(404).json({ mensaje: 'Usuario no encontrado.' });
    res.json(user);
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al actualizar el perfil.' });
  }
});

// ¿El usuario ya tiene otra playlist con ese nombre? (sin importar mayúsculas)
async function nombreRepetido(usuarioId, nombre, excluirId) {
  const nombreEscapado = nombre.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filtro = { usuarioId, nombre: { $regex: '^' + nombreEscapado + '$', $options: 'i' } };
  if (excluirId) filtro._id = { $ne: excluirId };
  return Boolean(await Playlist.exists(filtro));
}

// Obtener solo las playlists del usuario autenticado
app.get('/api/playlists', verificarToken, async (req, res) => {
  try {
    const listas = await Playlist.find({ usuarioId: req.usuario.id }).sort({ creadaEn: -1 });
    res.json(listas);
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al obtener playlists.' });
  }
});

// Obtener (o crear si no existe) la playlist de favoritos del usuario autenticado
app.get('/api/playlists/favoritos', verificarToken, async (req, res) => {
  try {
    const favoritos = await Playlist.findOneAndUpdate(
      { usuarioId: req.usuario.id, tipo: 'favoritos' },
      {
        $setOnInsert: {
          usuarioId: req.usuario.id,
          nombre: 'Favoritos',
          descripcion: 'Tus canciones favoritas.',
          canciones: [],
          tipo: 'favoritos'
        }
      },
      { returnDocument: 'after', upsert: true }
    );
    res.json(favoritos);
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al obtener favoritos.' });
  }
});

// Crear playlist asociada al usuario autenticado
app.post('/api/playlists', verificarToken, async (req, res) => {
  try {
    const { nombre, descripcion, canciones } = req.body;
    if (typeof nombre !== 'string' || nombre.trim().length < 3) {
      return res.status(400).json({ mensaje: 'El nombre de la playlist debe tener al menos 3 caracteres.' });
    }
    const cancionesLimpias = canciones === undefined ? [] : limpiarCanciones(canciones);
    if (cancionesLimpias === null) {
      return res.status(400).json({ mensaje: 'La lista de canciones no es válida.' });
    }

    if (await nombreRepetido(req.usuario.id, nombre)) {
      return res.status(409).json({ mensaje: 'Ya tienes una playlist con ese nombre.' });
    }

    const nueva = await Playlist.create({
      usuarioId: req.usuario.id,
      nombre: nombre.trim(),
      descripcion: typeof descripcion === 'string' ? descripcion.trim() : '',
      canciones: cancionesLimpias
    });

    res.status(201).json(nueva);
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al crear playlist.' });
  }
});

// Actualizar canciones/datos de una playlist SOLO si pertenece al usuario
app.put('/api/playlists/:id', verificarToken, async (req, res) => {
  try {
    const { nombre, descripcion, canciones } = req.body;
    if (nombre !== undefined && (typeof nombre !== 'string' || nombre.trim().length < 3)) {
      return res.status(400).json({ mensaje: 'El nombre de la playlist debe tener al menos 3 caracteres.' });
    }
    if (descripcion !== undefined && (typeof descripcion !== 'string' || descripcion.length > 200)) {
      return res.status(400).json({ mensaje: 'La descripción no es válida (máximo 200 caracteres).' });
    }
    const cancionesLimpias = canciones === undefined ? undefined : limpiarCanciones(canciones);
    if (cancionesLimpias === null) {
      return res.status(400).json({ mensaje: 'La lista de canciones no es válida.' });
    }

    const actual = await Playlist.findOne({ _id: req.params.id, usuarioId: req.usuario.id });
    if (!actual) {
      return res.status(404).json({ mensaje: 'Playlist no encontrada o no tienes permiso para editarla.' });
    }
    // Favoritos tiene nombre fijo: solo cambian sus canciones
    if (actual.tipo === 'favoritos' && (nombre !== undefined || descripcion !== undefined)) {
      return res.status(400).json({ mensaje: 'La playlist Favoritos no se puede renombrar.' });
    }
    if (nombre !== undefined && await nombreRepetido(req.usuario.id, nombre, actual._id)) {
      return res.status(409).json({ mensaje: 'Ya tienes una playlist con ese nombre.' });
    }

    const actualizada = await Playlist.findOneAndUpdate(
      { _id: req.params.id, usuarioId: req.usuario.id },
      {
        ...(nombre !== undefined && { nombre: nombre.trim() }),
        ...(descripcion !== undefined && { descripcion: descripcion.trim() }),
        ...(cancionesLimpias !== undefined && { canciones: cancionesLimpias })
      },
      { returnDocument: 'after', runValidators: true }
    );

    if (!actualizada) {
      return res.status(404).json({ mensaje: 'Playlist no encontrada o no tienes permiso para editarla.' });
    }
    res.json(actualizada);
  } catch (error) {
    res.status(400).json({ mensaje: 'ID de playlist inválido o error al actualizar.' });
  }
});

// Eliminar playlist SOLO si pertenece al usuario
app.delete('/api/playlists/:id', verificarToken, async (req, res) => {
  try {
    const eliminada = await Playlist.findOneAndDelete({
      _id: req.params.id,
      usuarioId: req.usuario.id
    });

    if (!eliminada) {
      return res.status(404).json({ mensaje: 'Playlist no encontrada o no tienes permiso para eliminarla.' });
    }
    res.json({ mensaje: 'Playlist eliminada correctamente.' });
  } catch (error) {
    res.status(400).json({ mensaje: 'ID de playlist inválido.' });
  }
});

// ==========================================
// HISTORIAL DE REPRODUCCIÓN (protegido, por usuario)
// ==========================================

// Últimas canciones escuchadas por el usuario autenticado (la más reciente primero)
app.get('/api/historial', verificarToken, async (req, res) => {
  try {
    const limite = Math.min(Math.max(parseInt(req.query.limite, 10) || 50, 1), 100);
    const entradas = await Historial.find({ usuarioId: req.usuario.id })
      .sort({ reproducidaEn: -1 })
      .limit(limite)
      .select('-usuarioId -__v');
    res.json(entradas);
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al obtener el historial.' });
  }
});

// Registra una reproducción. Si la canción ya estaba, solo actualiza la fecha y el contador
app.post('/api/historial', verificarToken, async (req, res) => {
  const cancion = limpiarCancion(req.body && req.body.cancion);
  if (!cancion) {
    return res.status(400).json({ mensaje: 'La canción no es válida.' });
  }

  const registrar = () => Historial.findOneAndUpdate(
    { usuarioId: req.usuario.id, 'cancion.id': cancion.id },
    { $set: { cancion, reproducidaEn: new Date() }, $inc: { reproducciones: 1 } },
    { upsert: true, returnDocument: 'after', projection: { usuarioId: 0, __v: 0 } }
  );

  try {
    res.status(201).json(await registrar());
  } catch (error) {
    // Dos reproducciones simultáneas pueden chocar con el índice único: se reintenta una vez
    if (error && error.code === 11000) {
      try {
        return res.status(201).json(await registrar());
      } catch (e) { /* cae al error de abajo */ }
    }
    res.status(500).json({ mensaje: 'Error al guardar en el historial.' });
  }
});

// Quita una canción del historial del usuario
app.delete('/api/historial/:cancionId', verificarToken, async (req, res) => {
  const cancionId = Number(req.params.cancionId);
  if (!Number.isSafeInteger(cancionId) || cancionId <= 0) {
    return res.status(400).json({ mensaje: 'ID de canción inválido.' });
  }
  try {
    const resultado = await Historial.deleteOne({ usuarioId: req.usuario.id, 'cancion.id': cancionId });
    if (resultado.deletedCount === 0) {
      return res.status(404).json({ mensaje: 'Esa canción no está en tu historial.' });
    }
    res.json({ mensaje: 'Canción quitada del historial.' });
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al modificar el historial.' });
  }
});

// Borra todo el historial del usuario
app.delete('/api/historial', verificarToken, async (req, res) => {
  try {
    const resultado = await Historial.deleteMany({ usuarioId: req.usuario.id });
    res.json({ mensaje: 'Historial borrado.', eliminadas: resultado.deletedCount });
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al borrar el historial.' });
  }
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`API ADA MUSIC escuchando en http://127.0.0.1:${PORT}`);
});
