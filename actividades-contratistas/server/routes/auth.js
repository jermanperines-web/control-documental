const express = require("express");
const {
  findUserByEmail,
  createUser,
  verifyPassword,
  publicUser,
} = require("../auth");

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post("/register", (req, res) => {
  const { nombre, email, password, invite } = req.body || {};
  if (!nombre || !String(nombre).trim()) {
    return res.status(400).json({ error: "Falta tu nombre." });
  }
  if (!email || !EMAIL_RE.test(String(email).trim())) {
    return res.status(400).json({ error: "El correo no es válido." });
  }
  if (!password || String(password).length < 8) {
    return res.status(400).json({ error: "La contraseña debe tener al menos 8 caracteres." });
  }
  const expected = process.env.INVITE_CODE || "";
  if (expected && invite !== expected) {
    return res.status(403).json({ error: "Código de invitación incorrecto." });
  }
  if (findUserByEmail(email)) {
    return res.status(409).json({ error: "Ya existe una cuenta con ese correo." });
  }
  const user = createUser({ nombre, email, password, rol: "analista" });
  req.session.userId = user.id;
  res.json({ user: publicUser(user) });
});

router.post("/login", (req, res) => {
  const { email, password } = req.body || {};
  const user = findUserByEmail(email || "");
  if (!user || !verifyPassword(user, password || "")) {
    return res.status(401).json({ error: "Correo o contraseña incorrectos." });
  }
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: "No se pudo iniciar sesión." });
    req.session.userId = user.id;
    res.json({ user: publicUser(user) });
  });
});

router.post("/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("connect.sid");
    res.json({ ok: true });
  });
});

router.get("/me", (req, res) => {
  if (!req.session || !req.session.userId) return res.json({ user: null });
  const { findUserById } = require("../auth");
  const user = findUserById(req.session.userId);
  res.json({ user: publicUser(user) });
});

module.exports = router;
