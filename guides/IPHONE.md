# Configuración del iPhone 8

Objetivo: iOS 16.7.16. Las instrucciones se deben comprobar en el dispositivo real; no se han ejecutado pruebas remotas.

## Instalar después de autorizar la publicación

Abre la dirección HTTPS publicada en Safari → Compartir → Agregar a pantalla de inicio → Agregar. Abre Hub desde su icono y deja terminar la descarga inicial. Después comprueba modo avión, cierre/reapertura y persistencia. Exporta JSON regularmente en Settings → Export JSON backup y guárdalo en Archivos.

Safari y las instalaciones en pantalla de inicio pueden tener almacenes separados. Usa una sola instalación principal; si cambias de una a otra, exporta y restaura. No hay sincronización en la nube.

Un enlace de plan de Personal Hub permite revisar y añadir varias rutinas a la vez con **Add routines**. Si Safari abre el enlace en una instalación distinta de la que usas, copia el enlace y pégalo en **Settings → All activities → Import routine plan** desde tu icono habitual. Los nombres del plan viajan en el fragmento del enlace y el sitio los procesa en el dispositivo.

En vertical y horizontal, Hub usa la altura visible de Safari (`100dvh` cuando está disponible) y deja espacio para las áreas seguras de iOS. Las barras del navegador y el teclado pueden reducir el espacio visible frente a la instalación desde la pantalla de inicio. Desactiva el bloqueo de orientación de iOS para poder girar. Las actividades aparecen en cuadros ordenados por hora, con iconos por actividad o categoría. El menú inferior queda visible al desplazar el área central.

Para iniciar una actividad, toca su cuadro o el círculo **Play** de la esquina inferior derecha. El círculo superior marca la actividad como completada. Las ilustraciones se incluyen en la caché offline.

En **Lists** puedes crear listas, añadir y editar elementos y marcarlos como hechos. Las listas y su avance se guardan en el dispositivo y se incluyen en el respaldo JSON. Si había notas en una versión anterior, están en **Lists → Saved notes**.

**Breakfast**, **Lunch** y **Dinner** son espacios reservados en Today y Calendar. Se pueden editar desde **Settings → All activities** y quedan fuera del cálculo de avance. **Cook** es una actividad con temporizador de 35 minutos. La cena queda indicada como opcional.

Usa las flechas junto a la fecha para revisar la agenda de otros días. Toca **Today** en el menú inferior para volver al día actual. Al tocar una actividad pendiente de hoy, Hub muestra 3, 2, 1 y abre el modo ambiental al iniciar la cuenta regresiva. Si hay otra sesión corriendo, Hub guarda su tiempo medido antes de iniciar la nueva. Puedes editar los minutos y la hora de inicio desde **Settings → All activities → Edit**.

## Temporizadores y sonido

El temporizador web recupera el tiempo transcurrido al volver a la app y limita lo registrado al objetivo. Toca la pantalla ambiental para volver a Today. La tarjeta activa muestra el tiempo restante y los controles **Pause / Resume** y **Stop**. **Stop** guarda el tiempo medido sin marcar la actividad como completada. Si un filtro oculta la tarjeta activa, queda una franja con los controles de la sesión. La transición respeta la preferencia de movimiento reducido del iPhone.

En Settings activa el sonido y pulsa Enable sound. Es un aviso con la app visible, no una alarma garantizada con el teléfono bloqueado. Para una alarma fiable al suspender la web, usa el temporizador nativo de Reloj.

### Atajo Hub Timer

1. En Atajos crea uno llamado **Hub Timer**.
2. Lee **Entrada del atajo** como número (acción de obtener números de la entrada, si es necesaria).
3. Usa **Iniciar temporizador**, duración igual a la entrada, unidad **minutos**.
4. Ejecútalo una vez desde Atajos, proporcionando un número, y confirma permisos.
5. En Hub → Settings → Timer shortcut name, guarda **Hub Timer**.
6. En **Settings → All activities**, abre **Details** y toca **Start native timer**. El Atajo recibe los minutos configurados en la actividad.

Hub envía el número de minutos como texto mediante el esquema `shortcuts://run-shortcut?name=…&input=text&text=…`. Los nombres de acciones pueden variar con idioma/versión. La alarma nativa no pausa ni completa el timer web y no devuelve el tiempo a Hub.

### Atajo Hub Reminder

1. Crea **Hub Reminder**.
2. Recibe **Entrada del atajo** como texto para el título.
3. Añade **Solicitar entrada** de tipo fecha y hora.
4. Añade **Agregar nuevo recordatorio**, título desde Entrada del atajo y alerta desde la fecha solicitada. Selecciona tu lista.
5. Ejecútalo una vez para permisos y guarda su nombre en Settings → Reminder shortcut name.
6. Desde una actividad toca **Create native reminder** y elige la fecha/hora en el atajo.

Los recordatorios nativos no se sincronizan de vuelta con el estado de la actividad.

## Siri y avisos proactivos

Crea **Open Hub**: una acción URL con tu dirección HTTPS final, seguida de Abrir URLs. Di **“Hey Siri, Open Hub”** (o la invocación de Siri configurada). Puede abrir Safari; no se garantiza el mismo contenedor de almacenamiento de la app instalada. Hub no escucha el micrófono continuamente y no reemplaza el comando de activación de Siri.

Para un aviso hablado a una hora concreta, crea en Atajos una automatización personal de **Hora del día** con **Leer texto**. Configura las opciones de confirmación que permita iOS 16 y verifica el resultado bloqueando la pantalla. También puedes usar alertas de Recordatorios. No hay un agente de ChatGPT enviando avisos automáticamente.

## Cumpleaños del Calendario del iPhone

### Importar desde Contactos, sin Atajos

1. Abre **Contactos → Listas**, mantén pulsada una lista y selecciona **Exportar**. Si iOS permite elegir los campos, conserva nombre y cumpleaños. Guarda el archivo **.vcf** en Archivos.
2. En Personal Hub, abre **Calendar → Birthdays → Import from Contacts**. Selecciona el archivo y toca **Import birthdays**. Hub lee el archivo en el dispositivo y guarda solo los nombres y días de cumpleaños.

Si la opción de exportar no aparece en el iPhone, también puedes exportar los contactos de iCloud desde una computadora, guardar el archivo en iCloud Drive y seleccionarlo en el iPhone. Esta importación toma los cumpleaños de Contactos que alimentan el calendario automático de iOS. Los eventos creados manualmente en Calendario se añaden con la opción de lista.

### Importar desde Atajos o pegar una lista

1. En Calendario, toca **Calendarios** y activa **Cumpleaños**, que muestra las fechas guardadas en Contactos.
2. En Atajos, crea **Hub Birthdays**. Añade **Buscar eventos del calendario** y filtra por **Calendario es Cumpleaños** y fecha de inicio dentro de los próximos doce meses. Permite acceso a Calendario si iOS lo solicita.
3. Añade **Repetir con cada elemento**. Dentro de la repetición, obtén el título y la fecha de inicio del evento. Formatea la fecha con formato personalizado `yyyy-MM-dd` y crea una línea de texto `fecha | título`. Al final, une los resultados con saltos de línea y cópialos al portapapeles.
4. En tu instalación habitual de Hub, abre **Calendar → Birthdays → Paste birthday list**. Pega el texto, revisa las líneas y guarda. También puedes escribir una línea manualmente.

Hub guarda el nombre y el día del año en el dispositivo. El aviso global aparece cinco días antes del cumpleaños o la siguiente vez que abras Hub, y sigue visible después de la fecha hasta que pulses **Dismiss message**. **Calendar** marca los cumpleaños con un punto y muestra sus nombres y las actividades al tocar el día. Descartar el aviso conserva el cumpleaños en el calendario. **Saved birthdays → Remove birthday** elimina el registro y sus avisos. El 29 de febrero se muestra el 28 en años no bisiestos. Importa de nuevo cuando agregues cumpleaños en iOS. Los cambios y eliminaciones de Calendario no se aplican automáticamente en Hub. Los respaldos de Hub incluyen los cumpleaños y el estado de sus avisos.

## Pantalla encendida y modo ambiental

La pantalla ambiental se activa con el botón de luna o tras los minutos de inactividad configurados. Muestra reloj, clima opcional y temporizador activo. Toca para regresar. No bloquea iOS ni sustituye la pantalla de bloqueo.

Wake Lock está sujeto a soporte, modo de batería y permisos. En apps instaladas de iOS 16 puede no funcionar aunque la API exista. Si lo necesitas, configura manualmente **Ajustes → Pantalla y brillo → Bloqueo automático → Nunca**. El modo de bajo consumo o una política del dispositivo pueden restringirlo. Hub muestra el fallo en vez de simular que mantendrá la pantalla encendida.

## Clima

### Apple Weather mediante Atajos

1. En Atajos, crea **Hub Weather**. Añade **Obtener clima actual** para tu ubicación actual o para la misma ciudad que consultas en Clima.
2. Obtén los detalles **Temperatura** y **Condición** del resultado. Configura el iPhone en Celsius o convierte la temperatura a Celsius en el Atajo. Usa **Obtener números de la entrada** para conservar solo el valor numérico de la temperatura.
3. Añade **Fecha actual** y **Dar formato a fecha** con formato **ISO 8601**. En una acción **Texto** coloca las tres variables en líneas separadas, en este orden: número en Celsius, condición y fecha con hora y zona. Añade **Copiar al portapapeles**.
4. Ejecuta el Atajo. En la misma instalación de Hub que usas a diario, abre **Settings → Import Apple Weather**, pega el texto y toca **Save weather reading**.

Hub muestra el valor recibido y la fecha de la última lectura. Actualízalo ejecutando el Atajo y pegando una lectura nueva. Compara la misma ubicación y unidad en Clima al hacer la primera prueba. El texto de la condición conserva el idioma recibido del Atajo. El dato se guarda en ese navegador o instalación de pantalla de inicio y queda fuera de los respaldos.

Mientras exista una lectura de Apple, Hub le da prioridad y deja de consultar Open-Meteo. **Settings → Clear Apple Weather reading** elimina esa lectura y recupera Open-Meteo si lo habías habilitado.

### Open-Meteo

El modo ambiental muestra por defecto el clima de Ciudad de México. La consulta usa coordenadas fijas y no solicita acceso a tu ubicación. Open-Meteo recibe esas coordenadas y la IP. En **Settings** puedes apagar el clima o elegir otra ubicación. Una lectura de Apple importada en los últimos 30 minutos tiene prioridad.

La app consulta solo mientras está visible, conserva la última observación y muestra su fecha. Al apagar el clima se cancela la consulta pendiente y se elimina su caché. No hay garantía de datos nuevos sin conexión.
## Activity alarms

Activity alarms appear while Personal Hub is visible, including its ambient display. A timed activity gets three alerts at 15, 10 and 5 minutes before its local start time. A two-step meal uses one sequence anchored to its earliest scheduled step. **Postpone** closes the alert until the next scheduled reminder. **Stop** turns off the remaining reminders for that occurrence. The final alert expires at the activity start time.

After a fresh launch, tap the app once to allow Safari to play audio. If needed, open **Settings → Activity alarms → Test alarm sound** to hear a preview and save the sound setting. Hub uses ambient Web Audio to follow the iPhone's Ring/Silent switch. Browsers without Web Audio still show visual alerts.

The in-app ambient display needs to stay visible for scheduled alarms. Once iOS locks the device or suspends the app, Hub cannot wake the phone or deliver a native alarm.
