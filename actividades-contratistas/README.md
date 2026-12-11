# Actividades con contratistas

App web para registrar y dar seguimiento a las actividades de prevención de riesgos con
empresas contratistas: revisión y generación de documentos, reuniones de seguimiento y
capacitaciones sobre la plataforma Tazki. Incluye panel resumen, ficha de contratistas y
un reporte semanal de gestión para presentar.

Es 100% páginas estáticas (sin servidor propio): usa **el mismo proyecto Firebase que el
Sistema de Control Documental** (`control-documental-e19e0`) para el login (Firebase
Authentication, correo y contraseña) y para guardar los datos (Firestore), en
colecciones nuevas y separadas (`gv_contratistas`, `gv_actividades`) que no tocan nada de
ese otro sistema.

## Quién puede entrar

Entra cualquier cuenta que ya tenga **rol "admin"** en la colección `usuarios` de ese
mismo proyecto Firebase (la misma colección que usa el Sistema de Control Documental
para dar acceso de administrador). Si alguien más necesita entrar, dale rol "admin" ahí
y automáticamente podrá entrar también aquí.

## Antes de usarla: agregar las reglas de seguridad

Ve a Firebase Console → tu proyecto `control-documental-e19e0` → Firestore Database →
pestaña "Reglas", y agrega el bloque que está en
[`firestore.rules.snippet.txt`](./firestore.rules.snippet.txt) (sin borrar las reglas que
ya tenías). Sin este paso, Firestore rechaza todas las lecturas y escrituras de esta app.

## Correrla en tu computador

No necesita Node ni `npm install`: son solo archivos estáticos. Desde esta carpeta:

```bash
cd public
python3 -m http.server 8080
```

y abre http://localhost:8080/login.html. (Cualquier servidor de archivos estáticos
sirve; este es solo el más a mano.)

## Publicarla con una dirección web propia (gratis)

1. Instala Firebase CLI (una sola vez): `npm install -g firebase-tools`
2. Inicia sesión (una sola vez, abre el navegador): `firebase login`
3. Desde esta carpeta (`actividades-contratistas/`):
   ```bash
   firebase use control-documental-e19e0
   firebase hosting:sites:create gv-actividades
   firebase deploy --only hosting:gv-actividades
   ```
4. Al terminar te entrega una dirección como `https://gv-actividades.web.app`. Esa es la
   app, ya con tu login.

El paso 3 crea un sitio de Hosting nuevo y separado (`gv-actividades`) dentro del mismo
proyecto Firebase, así no se mezcla ni reemplaza nada de lo que ya tengas publicado ahí.

## Estructura

- `public/login.html`: inicio de sesión (Firebase Auth).
- `public/index.html`: la app (panel, actividades, contratistas, reporte semanal).
- `public/js/firebase-init.js`: conexión a Firebase y funciones de guardado
  (`fbSave`/`fbGet`/`fbGetAll`/`fbDelete`), con la misma convención que usa el Sistema de
  Control Documental.
- `public/js/app.js`: toda la lógica de la app.

## Seguridad

- Las contraseñas las gestiona Firebase Authentication (no las ve ni las guarda esta
  app).
- El acceso real lo deciden las reglas de Firestore (`firestore.rules.snippet.txt`), no
  el código de la página: aunque alguien edite el HTML, sin rol "admin" Firestore le
  rechaza cualquier lectura o escritura.
