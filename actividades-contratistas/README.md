# Actividades con contratistas

App web para registrar y dar seguimiento a las actividades de prevención de riesgos con
empresas contratistas: revisión y generación de documentos, reuniones de seguimiento y
capacitaciones sobre la plataforma Tazki. Incluye panel resumen, ficha de contratistas y
un reporte semanal de gestión para presentar.

Tiene su propio backend (Node.js + Express) y base de datos (SQLite), con inicio de
sesión por correo y contraseña (sin depender de Claude ni de ninguna cuenta externa).

## Requisitos

- Node.js 18 o superior.

## Primeros pasos

```bash
npm install
cp .env.example .env
```

Edita `.env` y cambia:
- `SESSION_SECRET`: cualquier texto largo y aleatorio (p. ej. genera uno con `openssl rand -hex 32`).
- `INVITE_CODE`: el código que deberán escribir las personas nuevas al crear su cuenta
  desde `/register.html`. Compártelo solo con quien deba tener acceso. Para que nadie
  más pueda registrarse, bórralo después de crear las cuentas que necesites y deja
  `INVITE_CODE=` vacío (así `/register.html` queda deshabilitado).

Cargar datos de ejemplo (opcional, solo si la base está vacía):

```bash
npm run seed
```

Levantar el servidor:

```bash
npm start
```

Abre http://localhost:3000, crea tu cuenta en "Regístrate" (con el código de invitación)
e inicia sesión.

## Cómo está construida

- `server/index.js`: servidor Express, sesiones (guardadas en la misma base SQLite) y
  rutas protegidas.
- `server/db.js`: esquema de la base de datos (usuarios, contratistas, actividades).
- `server/auth.js`: registro, login (contraseñas con `bcrypt`) y el middleware que exige
  sesión iniciada.
- `server/routes/`: la API (`/api/auth`, `/api/contratistas`, `/api/actividades`,
  `/api/resumen`, `/api/reporte`).
- `public/`: las páginas (login, registro, app) y su JavaScript, sin frameworks.

## Seguridad y datos

- Las contraseñas nunca se guardan en texto plano: se cifran con `bcrypt`.
- Todas las rutas de datos (`/api/contratistas`, `/api/actividades`, `/api/resumen`,
  `/api/reporte`) exigen sesión iniciada.
- Hoy cualquier persona con el código de invitación puede crear una cuenta y ver o
  editar todos los datos (no hay roles de solo lectura todavía). Si varias personas van
  a usar la app, bórrales el código de invitación una vez creadas sus cuentas.
- La base de datos vive en `data/app.sqlite`. Haz respaldos de esa carpeta igual que de
  cualquier base de datos real: si se pierde, se pierde la información.

## Desplegarla para que no dependa de tu computador

Esto corre en cualquier servidor con Node.js (una VM pequeña, Railway, Render, Fly.io,
un servidor de la empresa, etc.). Puntos importantes para producción:

1. Define `NODE_ENV=production` y `SESSION_SECRET` con un valor propio.
2. Sirve la app detrás de HTTPS (la cookie de sesión se marca `secure` en producción,
   así que sin HTTPS el login no persistirá).
3. Usa un gestor de procesos (`pm2`, un servicio `systemd`, o lo que ofrezca tu
   plataforma de hosting) para que el servidor se reinicie solo si se cae.
4. Respalda periódicamente `data/app.sqlite`.

Dime en qué vas a alojarla (un servidor de GV Consultoría, Railway, Render, etc.) y te
dejo los pasos específicos para ese lugar.
