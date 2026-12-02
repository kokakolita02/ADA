require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET;

app.use(express.json());

// 1. Conexión a MongoDB
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('Conectado a MongoDB correctamente'))
  .catch(err => console.error('Error conectando a MongoDB:', err));

// 2. Esquemas y Modelos
const usuarioSchema = new mongoose.Schema({
  nombre: { type: String, required: true, trim: true },
  usuario: { type: String, required: true, unique: true, trim: true, lowercase: true },
  passwordHash: { type: String, required: true },
  creadoEn: { type: Date, default: Date.now }
});

const playlistSchema = new mongoose.Schema({
  usuarioId: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true },
  nombre: { type: String, required: true, trim: true },
  descripcion: { type: String, default: '', trim: true },
  canciones: { type: [Number], default: [] },
  creadaEn: { type: Date, default: Date.now }
});

const Usuario = mongoose.model('Usuario', usuarioSchema);
const Playlist = mongoose.model('Playlist', playlistSchema);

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

    // Crear playlist inicial de bienvenida para el usuario nuevo
    await Playlist.create({
      usuarioId: nuevoUsuario._id,
      nombre: 'Mis Favoritos',
      descripcion: 'Tu lista personal en ADA MUSIC.',
      canciones: [0, 1]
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

// Obtener solo las playlists del usuario autenticado
app.get('/api/playlists', verificarToken, async (req, res) => {
  try {
    const listas = await Playlist.find({ usuarioId: req.usuario.id }).sort({ creadaEn: -1 });
    res.json(listas);
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al obtener playlists.' });
  }
});

// Crear playlist asociada al usuario autenticado
app.post('/api/playlists', verificarToken, async (req, res) => {
  try {
    const { nombre, descripcion, canciones } = req.body;
    if (!nombre || nombre.trim().length < 3) {
      return res.status(400).json({ mensaje: 'El nombre de la playlist debe tener al menos 3 caracteres.' });
    }

    const nueva = await Playlist.create({
      usuarioId: req.usuario.id,
      nombre: nombre.trim(),
      descripcion: (descripcion || '').trim(),
      canciones: Array.isArray(canciones) ? canciones : []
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
    const actualizada = await Playlist.findOneAndUpdate(
      { _id: req.params.id, usuarioId: req.usuario.id },
      {
        ...(nombre !== undefined && { nombre: nombre.trim() }),
        ...(descripcion !== undefined && { descripcion: descripcion.trim() }),
        ...(canciones !== undefined && { canciones })
      },
      { new: true }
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

app.listen(PORT, '127.0.0.1', () => {
  console.log(`API ADA MUSIC escuchando en http://127.0.0.1:${PORT}`);
});
