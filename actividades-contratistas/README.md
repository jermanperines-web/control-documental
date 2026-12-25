# Actividades con contratistas

App web para registrar y dar seguimiento a las actividades de prevención de riesgos con
empresas contratistas: revisión y generación de documentos, reuniones de seguimiento y
capacitaciones sobre la plataforma Tazki. Incluye panel resumen, ficha de contratistas y
un reporte semanal de gestión para presentar.

Es 100% páginas estáticas (sin servidor propio): usa su propio proyecto Firebase
(`actividades-contratistas`), separado del Sistema de Control Documental, para el login
(Firebase Authentication, correo y contraseña) y para guardar los datos (Firestore).

## Quién puede entrar

Cualquier cuenta que crees en Firebase Console → Authentication → pestaña "Users" →
"Add user" de ese proyecto. No depende de ningún otro sistema.

## Antes de usarla: reglas de seguridad de Firestore

Ve a Firebase Console → proyecto `actividades-contratistas` → Firestore Database →
pestaña "Reglas", y pega el contenido de
[`firestore.rules.snippet.txt`](./firestore.rules.snippet.txt). Sin este paso, Firestore
rechaza todas las lecturas y escrituras.

## Correrla en tu computador

No necesita Node ni `npm install`: son solo archivos estáticos. Desde esta carpeta:

```bash
cd public
python3 -m http.server 8080
```

y abre http://localhost:8080/login.html.

## Publicarla con una dirección web propia (gratis, Firebase Hosting)

1. Instala Firebase CLI (una sola vez): `npm install -g firebase-tools`
2. Inicia sesión (una sola vez, abre el navegador): `firebase login`
3. Desde esta carpeta:
   ```bash
   firebase use actividades-contratistas
   firebase deploy --only hosting
   ```
4. Te entrega una dirección como `https://actividades-contratistas.web.app`. Esa es la
   app, ya con tu login.

## Estructura

- `public/login.html`: inicio de sesión (Firebase Auth).
- `public/index.html`: la app. Menú superior: Inicio (saludo y agenda), Actividades,
  Contratistas, Reuniones, Hallazgos, Documentos, Reportes y Prioridades.
- `public/js/firebase-init.js`: conexión a Firebase y funciones de guardado
  (`fbSave`/`fbGet`/`fbGetAll`/`fbDelete`).
- `public/js/app.js`: lógica de actividades, contratistas, estadísticas y reporte.
- `public/js/matriz.js`: pestaña "Matriz de prioridades" (Matriz de Eisenhower con
  calendario, delegación y vista Equipo), con interfaz distinta para administrador y
  usuario.
- `public/js/reuniones.js`: sección "Reuniones" (programa, calendario, seguimiento por
  empresa y resumen). Las reglas están en `reuniones-engine.js` (incluye los feriados, que
  hay que ampliar cada año) y los datos en `reuniones-datos.js`.
- `firestore.rules`: reglas de seguridad completas (publicar con
  `firebase deploy --only firestore:rules`).

## Seguridad

- Las contraseñas las gestiona Firebase Authentication (no las ve ni las guarda esta
  app).
- El acceso real lo deciden las reglas de Firestore (`firestore.rules.snippet.txt`), no
  el código de la página: sin sesión iniciada, Firestore rechaza cualquier lectura o
  escritura.
