# Validación exclusivamente local

**No se ha ejecutado ninguna prueba en el entorno remoto de desarrollo ni en GitHub.** Tampoco se ha abierto la aplicación en un navegador remoto para probarla. Esta guía y los archivos `tests/*.test.js` están preparados para la computadora del usuario.

## 1. Dominio y persistencia

Desde la raíz del repositorio, con Node.js 20 o superior:

```powershell
npm test
```

La suite cubre cambios de calendario, recurrencia semanal, tareas únicas vencidas, revisiones de agenda sin alterar el pasado, archivos/restauraciones, temporizadores suspendidos, pausas, cruce de medianoche, límites de duración, rechazos de respaldos inválidos, errores de cuota y ventanas desactualizadas. Los datos de prueba son genéricos y no se cargan en la app.

Repite en zonas horarias distintas si vas a viajar:

```powershell
$env:TZ = "America/Mexico_City"
npm test
$env:TZ = "America/New_York"
npm test
$env:TZ = "Asia/Tokyo"
npm test
Remove-Item Env:TZ
```

Estos comandos cambian la zona del proceso de Node, no la configuración del teléfono. La app usa el calendario local del dispositivo; viajar puede cambiar la fecha de "Today".

## 2. Interfaz en la computadora

```powershell
py -m http.server 8080 --bind 127.0.0.1 --directory docs
```

Abre http://localhost:8080/ y verifica manualmente:

- [ ] Pantalla vacía sin datos inventados; menús y textos en inglés. Prueba anchos de 320, 375 y 667 px, orientación horizontal y tamaño de texto aumentado.
- [ ] Crear tareas únicas/diarias/semanales, detalles largos y tareas futuras. Consultarlas en Settings → All activities.
- [ ] Editar nombre, fecha y frecuencia; completar/desmarcar; archivar/restaurar. Ver que los cambios de agenda no recalculen retroactivamente periodos anteriores.
- [ ] Guardar, editar y borrar notas. Introducir `<img src=x onerror=alert(1)>`: debe verse como texto sin ejecutarse.
- [ ] Iniciar un temporizador de un minuto, pausar, esperar, reanudar, recargar y guardar. La pausa no suma tiempo y guardar dos veces no duplica sesiones.
- [ ] Dejar el temporizador más tiempo que su objetivo: solo se guarda como máximo el objetivo. Verificar cruce de medianoche con el reloj automático; no usar datos reales para experimentos de cambio de hora.
- [ ] En Insights, comprueba que tres sesiones guardadas de 15 minutos de la misma actividad sumen 45 minutos en una sola barra. Cambia entre semana, mes y año. La semana empieza el lunes.
- [ ] Completa una actividad de 20 minutos sin iniciar el cronómetro. Comprueba que cuente 20 minutos el día de la finalización. Completa otra después de guardar 7 minutos medidos y verifica que cuente 7 sin sumar la duración planificada. Desmarca la primera y verifica que se retire su estimación.
- [ ] En Insights, comprueba que Today se muestre como una sola barra horizontal con el conteo de actividades completadas. Verifica que avance al marcar una actividad y retroceda al desmarcarla. Con cero actividades debe aparecer vacía y mostrar 0 of 0 done. Justo debajo, el gráfico mensual conserva una barra por día y las flechas para revisar otros meses.
- [ ] Marca una actividad como completada. Comprueba que la tarjeta se reduzca y las demás ocupen su espacio. Toca Done junto a las flechas y comprueba que siga marcada después de recargar. Toca su marca y comprueba que vuelva a la lista principal. Marca Breakfast sin iniciar el temporizador de cocina y comprueba que la tarjeta se retire y que Day progress en la pantalla ambiental cuente una sola actividad. Archiva una actividad en Settings → All activities y comprueba que la entrada conserve Details, Edit y Restore sin mostrar una etiqueta de estado.
- [ ] Marca un producto de Groceries como comprado y comprueba que desaparezca de inmediato y siga fuera después de recargar y sincronizar. En otra lista, comprueba que un elemento marcado siga visible.
- [ ] En Spending → Inventory, toca la palomita para mover productos entre In stock y Out of stock. Comprueba que el cambio sea inmediato, que recupere el conteo original después de recargar y que un producto antiguo sin conteo previo muestre Count needed.
- [ ] En Insights, comprueba que ambos ejes aparezcan, que el largo de las barras corresponda a la escala y que todos los días del mes compartan el mismo eje horizontal. Revisa un mes con cero finalizaciones.
- [ ] En Calendar, abre agosto de 2026, que ocupa seis filas. En horizontal, comprueba que Calendar, el mes, las flechas y Today compartan una línea y que los 31 días estén visibles. Vuelve a vertical y verifica que se conserve el diseño. Abre un día con varias entradas y comprueba que se desplace su lista.
- [ ] En un perfil de prueba, carga un cumpleaños pasado y un evento futuro del calendario compartido. Comprueba en todas las vistas que el aviso esté centrado y muestre el evento. Cambia su fecha o título conservando su ID en una copia local del feed, y espera la sincronización. Comprueba también al retirarlo, tras medianoche local, al volver al primer plano y con un cumpleaños anual al cambiar de año. Toca View y confirma que Calendar abra el día indicado.
- [ ] En Insights → Time spent by activity, comprueba en ambas orientaciones que This week, This month y This year tengan el mismo ancho, ocupen toda la fila y sigan filtrando las barras.
- [ ] Desde el icono de Hub en el iPhone 8, empieza a escala normal. Gira de vertical a horizontal y de regreso tres veces sin recargar. Repite en Calendar, Insights y con el aviso de cumpleaños visible. Comprueba que no haga falta alejar la pantalla ni desplazarla de lado. Después verifica que el pellizco siga ampliando y reduciendo la página.
- [ ] Amplía la página manualmente, gira el iPhone y comprueba que Hub respete la escala elegida. Reduce la escala y repite las rotaciones. En Inventory, verifica un nombre largo, la cantidad y el último ciclo en ambas orientaciones, sin que se tapen entre sí ni con la palomita.
- [ ] En una instalación que ya recibió la lista compartida Notes, sincroniza y comprueba que desaparezcan únicamente los puntos publicados que ya se completaron. Conserva un punto local de prueba y comprueba que siga visible.
- [ ] En Today, revisa las tarjetas normales y las de comida. Play queda abajo a la derecha y Check arriba a la derecha. Comprueba que ambos controles sigan funcionando.
- [ ] En el iPhone 8, gira de vertical a horizontal y vuelve a vertical en las cinco pantallas, en Settings y en el modo ambiental. Comprueba que la navegación siga visible, que el contenido se pueda desplazar y que el aviso de cumpleaños aparezca centrado. Abre la búsqueda de Inventario y un formulario para comprobar que Safari no amplíe la página al enfocar un campo.
- [ ] En ambas orientaciones, revisa la tabla de Inventory en In stock, Out of stock, filtros de Category y búsqueda. Comprueba que un nombre largo se parta dentro de su columna y que cantidad, último ciclo y controles queden visibles sin desplazamiento horizontal.
- [ ] En Inventory, reduce un producto de tres unidades a dos, recarga y comprueba que se conservó. Reduce a cero y verifica que la fila salga mientras sus vecinas se reacomodan. Usa + desde Out of stock y comprueba que vuelve con una unidad. Repite con la palomita, con movimiento reducido y en ambas orientaciones. Comprueba que los productos en kg y L conserven su control de palomita.
- [ ] En Spending → Overview, verifica que Weekly sea la escala inicial. Usa los botones, desliza horizontalmente y pellizca sobre el gráfico. Comprueba fechas, sumas y desglose en Daily, Weekly, Monthly y Yearly, con fechas que crucen mes y año. Confirma que se pueda desplazar verticalmente el contenido y que el área fuera del gráfico conserve el zoom del navegador.
- [ ] Toca barras con y sin gastos y comprueba la fecha y el importe exacto en MXN. Prueba la selección con flechas y VoiceOver en modo semanal y mensual. En Daily, toca la barra para ver sus recibos.
- [ ] Abre Give Gasto en Activities y en Calendar los días 15 y 30, el 28 de febrero y el 29 de febrero de un año bisiesto. Sincroniza dos veces y confirma que cada día tenga una sola actividad.
- [ ] Edita un producto de dos cartones de 12 unidades. Comprueba 24 unidades, resta una, recarga y confirma 23. Verifica el costo original, el costo por unidad y un recibo posterior con el nombre y la unidad anteriores. Comprueba que se rechacen conversiones que pierden precisión y nombres que duplican otro producto.
- [ ] Toca 14-Day Spending Forecast en ambas orientaciones. Revisa el desglose al pasar un producto a Out of stock y al reabastecerlo, y con un cargo mensual ya pagado. Confirma que el mismo producto no se sume dos veces y que el historial insuficiente aparezca claramente.
- [ ] En un perfil de prueba, verifica el pronóstico con un historial escaso y con al menos seis meses completos que incluyan un cargo mensual y una compra excepcional. Confirma que cambiar la escala conserva el mes proyectado, que actualizar un gasto vuelve a calcular la proyección y que los totales reales coinciden con los registros.
- [ ] Restaura un respaldo v1 con finalizaciones. Exporta el respaldo completo y luego Export completed activities. Comprueba que ambas copias incluyan las finalizaciones y que la segunda excluya sesiones, listas y notas.
- [ ] Exportar y restaurar JSON. Comprobar notas y registros, temporizador pausado y permisos apagados. Cancelar la confirmación no cambia nada.
- [ ] Importar JSON truncado, versión desconocida, valores anidados incorrectos y archivo mayor de 2,5 MB: se rechazan sin cambiar los datos actuales.
- [ ] Abrir dos pestañas. Cambiar datos en una: la otra se actualiza y no descarta un formulario abierto. No depender de escrituras simultáneas: editar en una sola ventana.
- [ ] Navegar con teclado, Escape para cerrar diálogos, retorno del foco, etiquetas de formularios, VoiceOver en el iPhone y lector de pantalla si está disponible en Windows.

## 3. Offline y actualizaciones

En localhost se permite Service Worker. Espera a la instalación; recarga una vez para confirmar control. En herramientas del navegador, Application → Service Workers/Cache Storage, confirma los archivos de Hub.

- [ ] Cambia a Offline en Network y recarga. Deben cargar interfaz, iconos y módulos; crear/editar tareas sigue funcionando.
- [ ] El clima no impide abrir la app sin conexión; muestra la última observación o un estado de indisponibilidad.
- [ ] Exporta una copia. Modifica localmente un texto visible y cambia el sufijo `v1` del cache VERSION en `docs/sw.js` a `v2`.
- [ ] Vuelve a Online. Comprueba que la versión nueva se descarga y que un formulario abierto conserva su contenido.
- [ ] Guarda o cierra el formulario. Comprueba la recarga automática y que tareas, notas, sesiones y temporizador sobrevivan.
- [ ] Vuelve a Offline y recarga. La nueva versión debe funcionar sin internet. Confirma que solo se limpió el caché de este scope, no datos de usuario ni otros proyectos.

No subas los cambios de validación de ejemplo al repositorio sin revisarlos.

## 4. iPhone 8 real

HTTP desde una IP de Windows en la red Wi-Fi no equivale a HTTPS/localhost en el iPhone: no valida plenamente la instalación offline ni los permisos de la PWA. No des por verificado iOS por pasar pruebas en Chrome.

Sin publicar Pages todavía, hay dos alternativas locales: probar la interfaz por una red privada de confianza (sin garantizar PWA), o configurar un servidor HTTPS en tu PC con un certificado confiado explícitamente por tu iPhone. El certificado, IP y confianza dependen de tu red y no están configurados por este proyecto. No expongas puertos a internet.

Para una comprobación básica de interfaz por Wi-Fi, opcionalmente ejecuta:

```powershell
py -m http.server 8080 --bind 0.0.0.0 --directory docs
ipconfig
```

Abre `http://IP-PRIVADA-DE-TU-PC:8080/` en Safari. Permite el firewall únicamente en redes privadas; detén el servidor al terminar. Este modo necesita temporalmente tu PC encendida y sirve solo para validar interfaz.

Cuando se autorice HTTPS/Pages, sigue IPHONE.md y comprueba en el dispositivo real: instalación desde Safari, modo avión y relanzamiento, temporizador tras bloquear/desbloquear, audio tras un toque, Atajos, permiso de ubicación rechazado, revocación del clima, Wake Lock denegado y restauración desde Archivos. Registra los resultados antes de usarlo como recordatorio principal.

## Registro de resultados

| Comprobación | Estado inicial | Resultado local |
| --- | --- | --- |
| Suite Node | Pendiente | |
| UI/teclado | Pendiente | |
| Offline/actualización | Pendiente | |
| iPhone 8/iOS 16.7.16 | Pendiente | |
| Audio y Atajos nativos | Pendiente | |
| Clima y permisos | Pendiente | |
