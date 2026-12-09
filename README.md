# Personal Hub

Panel personal creado desde cero para **iPhone 8 / iOS 16.7.16**. Interfaz en inglés y modo oscuro, datos en el dispositivo y presupuesto de $0 MXN.

**Estado:** PWA publicada desde `main` en GitHub Pages. Las pruebas se ejecutan exclusivamente en la computadora local del usuario. No hay workflows de pruebas ni CI de pruebas.

## Arquitectura

HTML semántico, CSS responsive y JavaScript con módulos ES nativos. Sin frameworks, dependencias de ejecución, fuentes externas, proceso de compilación ni backend. El código que se aloja es exactamente `docs/`.

| Archivo | Responsabilidad |
| --- | --- |
| `docs/src/domain.js` | Calendario local, recurrencias, historial, temporizadores y estadísticas |
| `docs/src/schema.js` | Validación completa y formato versionado de respaldos |
| `docs/src/storage.js` | Persistencia; errores de escritura y ventanas con datos desactualizados |
| `docs/src/completion-storage.js` | Historial de finalizaciones en IndexedDB y migración del registro anterior |
| `docs/src/platform.js` | Audio, Wake Lock, descargas y enlaces a Atajos |
| `docs/src/weather.js` | Clima opcional, caché y límite de consultas |
| `docs/src/app.js` | Interfaz y coordinación de efectos del navegador |
| `docs/src/spending-view.js` | Panel de gastos, revisión de tickets e inventario |
| `docs/sw.js` | Archivos offline y actualizaciones automáticas |

Se eligió JavaScript modular en lugar de añadir TypeScript y un compilador: mantiene la publicación estática directa y la ejecución ligera. Los datos importados se validan en tiempo de ejecución; la lógica de dominio está separada de la interfaz.

## Incluido

- Actividades únicas, diarias, semanales o cada 2–365 días, con minutos por sesión y fecha final opcional para repeticiones. Las recurrencias siguen el calendario desde la fecha de inicio.
- Filtro por categoría en **Settings → All activities**, edición, archivo y restauración.
- Tarjetas desplazables, detalle, completar/desmarcar y listado de todas las actividades, incluidas las futuras.
- Notas con edición y eliminación.
- Temporizador persistente con pausa, reanudación y guardado del tiempo. Recupera el tiempo transcurrido al volver; se limita al objetivo para no sumar días de ausencia.
- Estadísticas mensuales y anuales, gráficos y tablas accesibles.
- Respaldos JSON con validación, confirmación antes de reemplazar y preservación de datos ilegibles para recuperación.
- PWA y caché del shell para uso offline después de la primera instalación correcta.
- Pantalla ambiental con hora, clima opcional y cuenta regresiva activa.
- Atajos configurables para iniciar temporizadores o crear recordatorios nativos.

Archivar conserva el historial. Si una tarea única debía ocurrir mientras estaba archivada, restaurarla la programa para hoy; una tarea ya vencida antes de archivar conserva su fecha original.

Por ejemplo, para una revisión breve que toca cada tres días, selecciona **Repeat → Every N days**, escribe **3** y fija **Minutes per session** según el tiempo que quieras dedicarle. Saltar una sesión no mueve la agenda. **End date** incluye esa fecha si le corresponde una sesión. Los respaldos v1 anteriores siguen siendo importables. Para recuperar las nuevas reglas de agenda usa esta versión o una posterior.

## Empezar en Windows

En PowerShell, con Git y Python instalados:

```powershell
git clone --branch feat/personal-hub-v1 https://github.com/BrayanQuirino/personal-hub.git
cd personal-hub
py -m http.server 8080 --bind 127.0.0.1 --directory docs
```

Abre **http://localhost:8080/** en tu computadora. Detén el servidor con `Ctrl+C`. No abras `index.html` directamente como archivo: los módulos y el Service Worker requieren un servidor.

Si ya clonaste el repositorio, entra en su carpeta y usa `git fetch origin` y `git switch --track origin/feat/personal-hub-v1` si la rama aún no existe localmente. Si ya existe, `git switch feat/personal-hub-v1` y `git pull --ff-only`.

Con Node.js 20 o superior instalado, ejecuta las pruebas **solo en tu computadora**:

```powershell
npm test
```

No requiere `npm install`: se utiliza el runner integrado de Node. [Guía de validación local](guides/LOCAL_VALIDATION.md).

## iPhone y publicación futura

El servidor de Windows sirve para desarrollar y validar. El uso diario final será desde un sitio HTTPS estático y desde la caché offline, sin mantener Windows encendido.

La preparación para Pages está en `docs/`, con rutas relativas y `.nojekyll`. **No se ha habilitado Pages ni publicado el sitio.** [Publicación manual cuando se autorice](guides/DEPLOYMENT.md) y [configuración del iPhone y Atajos](guides/IPHONE.md).

## Datos y permisos

Sin cuentas propias, telemetría, cookies de seguimiento ni envíos automáticos de tareas/notas. Los campos se muestran mediante `textContent`. La política CSP restringe scripts al mismo origen y conexiones al mismo origen y Open-Meteo.

`localStorage` conserva el estado general. IndexedDB guarda una entrada por finalización y permite que Today e Insights lean solo las fechas necesarias. Cuando IndexedDB está disponible, el historial anterior se migra al abrir Hub y se conserva la copia de origen. **Export JSON backup** reúne los datos en el formato v1. **Export completed activities** genera un JSON que contiene solo las finalizaciones. iOS puede borrar los datos web y cada instalación tiene su propio historial. Guarda los respaldos en Archivos.

El modo ambiental muestra el clima de Ciudad de México por defecto. También puedes importar una lectura de Apple Weather mediante Atajos. Hub la guarda en el dispositivo y muestra la fecha de la última lectura. [Configurar el Atajo](guides/IPHONE.md#apple-weather-mediante-atajos).

Open-Meteo recibe las coordenadas de la ciudad y la IP. El modo ambiental puede usar la ubicación predeterminada sin solicitar acceso a tu ubicación. La consulta se hace como máximo cada 30 minutos tras una respuesta correcta y los reintentos fallidos se separan por al menos un minuto. Hub muestra la atribución y la fecha de observación. Una lectura de Apple de menos de 30 minutos tiene prioridad.

Restaurar un respaldo requiere confirmación, pausa cualquier temporizador importado y desactiva clima, audio y Wake Lock hasta volver a configurarlos. No se borran datos personales al actualizar los archivos offline.

## Límites reales

- El temporizador usa marcas de tiempo; un cambio manual importante del reloj puede alterar el cálculo. Mantén fecha/hora automáticas. El intervalo visual no mantiene iOS ejecutándose en segundo plano.
- El sonido requiere un toque y que la app esté visible. Para alarmas con el teléfono bloqueado usa Reloj/Recordatorios nativos. Los Atajos no sincronizan resultados con Hub.
- Wake Lock puede fallar en apps de pantalla de inicio con iOS 16; hay una alternativa manual en la guía del iPhone. El modo ambiental no es la pantalla de bloqueo de iOS.
- No se implementa Web Push ni un programador de tareas en un servidor: Pages es estático. Siri se integra mediante Atajos configurados por el usuario.
- Se detectan ventanas desactualizadas antes de escribir y se conservan formularios abiertos; no hay transacciones atómicas entre pestañas con `localStorage`. Usa una sola ventana para editar datos críticos.
- Límites iniciales: 1.000 actividades, 1.000 notas, 20.000 registros de cada tipo de historial y snapshot/archivo de hasta 2,5 MB. Al alcanzar un límite se rechaza la operación sin reemplazar el último snapshot guardado.

[Decisiones y fuentes técnicas](guides/TECHNICAL_NOTES.md).
