const bcrypt = require("bcryptjs");
const db = require("./db");

const SALT_ROUNDS = 12;

function findUserByEmail(email) {
  return db
    .prepare("SELECT * FROM users WHERE email = ?")
    .get(String(email || "").trim().toLowerCase());
}

function findUserById(id) {
  return db.prepare("SELECT * FROM users WHERE id = ?").get(id);
}

function countUsers() {
  return db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
}

function createUser({ nombre, email, password, rol }) {
  const hash = bcrypt.hashSync(password, SALT_ROUNDS);
  const info = db
    .prepare(
      "INSERT INTO users (nombre, email, password_hash, rol) VALUES (?, ?, ?, ?)"
    )
    .run(nombre.trim(), email.trim().toLowerCase(), hash, rol || "analista");
  return findUserById(info.lastInsertRowid);
}

function verifyPassword(user, password) {
  return bcrypt.compareSync(password, user.password_hash);
}

function publicUser(user) {
  if (!user) return null;
  return { id: user.id, nombre: user.nombre, email: user.email, rol: user.rol };
}

// Exige sesión iniciada. Para una API, responde 401 en JSON; para una página,
// redirige a /login.html conservando a dónde iba.
function requireAuth(req, res, next) {
  if (req.session && req.session.userId) {
    const user = findUserById(req.session.userId);
    if (user) {
      req.user = user;
      return next();
    }
  }
  if (req.originalUrl.startsWith("/api/")) {
    return res.status(401).json({ error: "No has iniciado sesión." });
  }
  return res.redirect("/login.html?next=" + encodeURIComponent(req.originalUrl));
}

module.exports = {
  findUserByEmail,
  findUserById,
  countUsers,
  createUser,
  verifyPassword,
  publicUser,
  requireAuth,
};
