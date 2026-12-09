# Publicación futura en GitHub Pages

El proyecto está preparado; **no se ha publicado** y esta guía no autoriza hacerlo. No hay que contratar un dominio, Cloudflare ni servicios adicionales.

Después de validar localmente y recibir la instrucción de publicar:

1. Revisa y fusiona la rama `feat/personal-hub-v1` en `main`.
2. En el repositorio, abre Settings → Pages.
3. Selecciona Deploy from a branch, rama `main`, carpeta `/docs` y Save.
4. Espera la publicación y confirma Enforce HTTPS.
5. La dirección esperada será `https://brayanquirino.github.io/personal-hub/`. Verifícala con GitHub antes de compartirla; no es un sitio activo por el hecho de documentar esta URL.

No hay compilación de la aplicación ni workflows de pruebas. **GitHub Pages usa su propio proceso interno de despliegue incluso al publicar desde una rama**; esto es alojamiento, no una ejecución de la suite de pruebas. La suite sigue siendo exclusivamente local.

Todos los recursos son relativos; manifest y Service Worker están limitados al subdirectorio. `.nojekyll` evita el procesamiento Jekyll del contenido estático. El contenido del repositorio y los archivos alojados serán públicos; tus datos se crean en el navegador y nunca deben guardarse en `docs/`.

Para actualizar la app, incrementa VERSION en `docs/sw.js` junto con cualquier modificación de archivos del shell y mantén su lista FILES completa. Publica el conjunto coherente en un solo commit. La app descarga la versión completa y recarga automáticamente cuando la pantalla principal está disponible. El esquema de datos se mantiene separado del número de versión del caché.

Fuente oficial: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
