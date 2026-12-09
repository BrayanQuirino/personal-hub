# Decisiones y fuentes

Comprobación documental: 7 de diciembre de 2026. Las fuentes respaldan el diseño; no sustituyen la validación en el iPhone del usuario.

## Plataforma mínima

La app usa ES modules, `<dialog>`, formularios nativos y CSS sin framework. El Service Worker y manifest usan rutas relativas para funcionar bajo `/personal-hub/`. El runtime no necesita Node ni Python en el teléfono: son herramientas locales opcionales de desarrollo. No se incorpora código del prototipo anterior.

El modelo de datos es un snapshot versionado. Las tareas recurrentes se calculan por fecha local, sin crear miles de ocurrencias al arrancar. Revisiones de agenda y periodos de archivo preservan expectativas históricas; los registros de tiempo y completado guardan título/categoría de ese momento. La interfaz de tareas muestra el título actual. Una tarea única vencida conserva su fecha original para las estadísticas y aparece como pendiente en Today.

El temporizador persiste intervalos y el inicio del tramo activo. Al volver se calcula tiempo transcurrido, se limita al objetivo y se registra por fecha local. Esto no prueba que la web estuviera ejecutándose o que el usuario estuviera realizando la tarea mientras la app estaba suspendida. El tiempo queda pendiente hasta Save time.

## iOS: posibilidades y límites

| Función | Implementación y límite |
| --- | --- |
| PWA instalable | Manifest, iconos PNG y meta de Apple; instalación manual desde Safari. |
| Offline | Shell completo en caché tras instalación correcta; los datos personales siguen en almacenamiento local. |
| Actualización | Caché versionada. Activación automática tras descargar el shell completo. La recarga espera hasta que se cierre el formulario y terminen las escrituras en curso. |
| Audio | Web Audio tras gesto explícito, únicamente con app visible. No promete alarma en segundo plano. |
| Wake Lock | Detección y solicitud con manejo del rechazo. iOS 16 puede fallar en Home Screen; se documenta Auto-Lock manual. |
| Web Push | iOS 16.4+ lo admite en apps añadidas a Home Screen, con permiso por gesto. Este MVP **no** incorpora remitente/servidor push ni finge que un setTimeout sea un recordatorio del sistema. |
| Siri y Atajos | Enlaces documentados que pasan minutos o título a un Atajo configurado por el usuario. No hay lectura/escritura directa de Reloj/Recordatorios ni sincronización de retorno. |
| ChatGPT | Texto revisable y compartido manualmente con el sitio oficial. No usa API ni credenciales. |

Fuentes primarias:

- Apple, esquemas URL de Atajos: https://support.apple.com/en-euro/guide/shortcuts/apd624386f42/10.0/ios/27 (documentación actual; las acciones concretas se deben verificar en iOS 16).
- WebKit, Web Push en iOS 16.4: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- WebKit, corrección de Screen Wake Lock en Home Screen Web Apps con iOS 18.4: https://webkit.org/blog/16574/webkit-features-in-safari-18-4/
- WebKit, incidencia histórica: https://bugs.webkit.org/show_bug.cgi?id=254545

## Clima gratuito y consentimiento

Open-Meteo proporciona API sin clave para uso personal no comercial. Se usan `current=temperature_2m,weather_code`, `timeformat=unixtime` y coordenadas redondeadas a dos decimales. La fecha mostrada es la de observación, no una afirmación de condiciones en vivo. La app muestra atribución, no manda tareas/notas al servicio, omite credenciales y Referer y no consulta sin la opción guardada por el usuario.

- Condiciones y límites gratuitos: https://open-meteo.com/
- Parámetros del endpoint: https://open-meteo.com/en/docs
- Implementación oficial / CORS: https://github.com/open-meteo/open-meteo

## Verificación y publicación

Se escribió una suite Node sin dependencias, con escenarios de riesgo de calendario, tiempo y recuperación. **No se ejecutó**: lo exige la regla de pruebas exclusivamente en la computadora del usuario. No se realizaron verificaciones de sintaxis ejecutables, pruebas visuales, conexiones de clima desde la app ni pruebas en el dispositivo. La revisión del código fue por lectura.

No existe despliegue de esta implementación. La estructura `/docs` admite publicación estática desde una rama cuando se autorice. GitHub Pages genera internamente un proceso de alojamiento; no se añade ni se ejecuta un workflow propio de pruebas.

- GitHub Pages: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
