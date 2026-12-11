require("dotenv").config();
const path = require("path");
const express = require("express");
const session = require("express-session");
const SqliteStore = require("better-sqlite3-session-store")(session);
const db = require("./db");
const { requireAuth } = require("./auth");

const authRoutes = require("./routes/auth");
const contratistasRoutes = require("./routes/contratistas");
const actividadesRoutes = require("./routes/actividades");
const resumenRoutes = require("./routes/resumen");
const reporteRoutes = require("./routes/reporte");

const app = express();
const PORT = process.env.PORT || 3000;

if (!process.env.SESSION_SECRET && process.env.NODE_ENV === "production") {
  console.error("Falta SESSION_SECRET en el entorno. Copia .env.example a .env y configúralo.");
  process.exit(1);
}

app.disable("x-powered-by");
app.use(express.json());
app.use(
  session({
    store: new SqliteStore({ client: db, expired: { clear: true, intervalMs: 15 * 60 * 1000 } }),
    secret: process.env.SESSION_SECRET || "solo-para-desarrollo-local",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 24 * 14, // 14 días
    },
  })
);

// Autenticación (login, registro, sesión) — nunca requiere estar logueado.
app.use("/api/auth", authRoutes);

// A partir de aquí, toda la API exige sesión iniciada.
app.use("/api/contratistas", requireAuth, contratistasRoutes);
app.use("/api/actividades", requireAuth, actividadesRoutes);
app.use("/api/resumen", requireAuth, resumenRoutes);
app.use("/api/reporte", requireAuth, reporteRoutes);

// Páginas protegidas: si no hay sesión, requireAuth redirige a /login.html
app.get(["/", "/app.html"], requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "app.html"));
});

app.use(express.static(path.join(__dirname, "..", "public")));

app.use((req, res) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ error: "No encontrado." });
  res.status(404).send("Página no encontrada.");
});

app.listen(PORT, () => {
  console.log(`GV Contratistas escuchando en http://localhost:${PORT}`);
});
