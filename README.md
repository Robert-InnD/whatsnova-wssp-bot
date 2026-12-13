# WhatsNova · Bot de WhatsApp con panel local

Aplicación local que conecta WhatsApp Web mediante WPPConnect, guarda el historial en SQLite y puede responder con un proveedor de IA. Incluye panel para conversaciones, datos del negocio, promociones y archivos.

## Inicio

1. Ejecuta `start.bat` en Windows o `npm start` desde esta carpeta.
2. Abre [el panel local](http://127.0.0.1:3000) si no se abre automáticamente. El panel aparece mientras WhatsApp inicia.
3. Si WhatsApp lo solicita, escanea el QR desde la aplicación de WhatsApp en tu teléfono.
4. En Asistente, revisa la configuración y usa **Probar respuesta**. Activa las respuestas automáticas solo cuando estés listo.

## Nombres de contactos

El panel identifica cada conversación por su número o identificador de WhatsApp. Cuando está disponible, guarda el nombre de la agenda o perfil recibido junto al mensaje. También reconoce presentaciones breves como «Me llamo Ana» o «Mi nombre es Ana María». El nombre se usa como referencia para la IA y se puede modificar desde **Editar nombre** en la conversación; las ediciones manuales prevalecen sobre las detecciones automáticas. Un nombre de perfil puede ser un apodo y no siempre estará disponible. Si el nombre es desconocido, el asistente puede preguntarlo sin dejar de atender la consulta.

## Fotos y documentos

Sube a Biblioteca los archivos que quieras compartir y usa nombres descriptivos, por ejemplo `Carta de servicios.pdf` o `Foto del local.jpg`. Con respuestas automáticas activadas, el bot intenta enviar un archivo cuando el cliente lo pide por su nombre o solicita un tipo de archivo que tiene una sola coincidencia. Si hay varias opciones, pregunta cuál desea; si no encuentra una coincidencia, lo indica. El reconocimiento usa el nombre y tipo del archivo, no lee su contenido.

También puedes abrir una conversación, pulsar el clip y seleccionar un archivo de la biblioteca. Se adjunta el archivo real al mensaje; el texto que escribas se envía como descripción opcional.

El bot espera 4 segundos después del último mensaje para agrupar los mensajes consecutivos de cada contacto (hasta 12 segundos desde el primero). Después responde con el contexto conjunto. Al enviar un archivo, lo presenta primero y añade un mensaje complementario al finalizar.

En Biblioteca también puedes escribir textos sobre servicios, precios y condiciones. Se incluyen los textos activos en las respuestas. Al subir una imagen o PDF, WhatsNova intenta guardar el texto detectado; puedes revisarlo, corregirlo o desactivar su uso. Los archivos subidos antes de esta función pueden analizarse con el botón **Analizar**. Para responder, la IA recibe algunos fragmentos relevantes, no necesariamente todo el contenido de todos los archivos.

Los PDF se procesan localmente para extraer texto de hasta 20 páginas. Las imágenes y hasta 5 páginas de PDF con poco texto se envían al proveedor de IA configurado para su interpretación. La extracción puede contener errores; revisa especialmente precios y fechas. Si la IA no admite imágenes o falla, el panel lo indica y permite reintentar o agregar el texto manualmente.

## Asistente de administración

En **Asistente admin** puedes pedir, por ejemplo, «¿Quiénes preguntaron por promociones?» y revisar los fragmentos encontrados. Busca palabras en los mensajes recibidos que WhatsNova tiene guardados; no importa conversaciones anteriores a su instalación y conserva hasta 1000 mensajes por contacto. Las coincidencias pueden incluir menciones que no sean preguntas y omitir expresiones distintas.

Después puedes dictar un mensaje o redactarlo en el panel. Selecciona hasta 20 destinatarios, revisa los nombres y el texto, y confirma el envío. WhatsNova registra los resultados; un envío no confirmado debe revisarse en WhatsApp antes de reintentarlo. El asistente no envía mensajes al buscar ni al preparar un borrador.

## Sesión de IA

El modo Codex busca una sesión local ya iniciada y la utiliza automáticamente. La sesión de la aplicación ChatGPT de escritorio no siempre proporciona una credencial accesible a Codex; si no existe una sesión de Codex válida, hay que iniciarla o renovarla. La detección local no garantiza que un modelo esté disponible: compruébalo con **Probar respuesta**.

El proxy integrado usa el componente `packages/openai-oauth/dist` del proyecto vecino `00000000 Proyecto Escaner de Cartillas Nobel`, o la ruta indicada por `OAUTH_PROXY_ROOT`. Usa una copia temporal del token de acceso, sin el token de renovación, y no escribe en la sesión compartida de Codex. Si la sesión caduca, renuévala desde Codex; el bot intentará iniciar de nuevo el proxy al probar o usar la IA. Como alternativa se puede configurar una clave API o OpenClaw.

El panel escucha solo en `127.0.0.1`. No expongas los puertos locales con túneles ni los publiques en Internet. Las sesiones de WhatsApp, los datos y la configuración están en carpetas locales excluidas por `.gitignore`.

## Comprobaciones

`npm test` revisa la sintaxis y ejecuta pruebas locales del procesamiento de mensajes y del aislamiento de credenciales. No sustituye una prueba real de WhatsApp ni de la IA.
