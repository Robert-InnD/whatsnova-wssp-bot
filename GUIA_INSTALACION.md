# Guía de instalación y puesta en marcha · WhatsNova

Esta guía explica cómo instalar, configurar y arrancar **WhatsNova** desde cero después de descargarlo o clonarlo desde GitHub.

---

## 1. Requisitos previos

- **Node.js 22.5 o superior** (utiliza `node:sqlite` integrado).
- **npm** (incluido con Node.js).
- **Google Chrome o Chromium** instalado en el equipo (usado por WPPConnect / Puppeteer para WhatsApp Web).
- Un teléfono con **WhatsApp** para vincular la sesión mediante código QR.
- Un proveedor de IA (opcional si solo usarás el **Modo CRM**):
  - **OpenAI API Key** (`sk-...`), o
  - **ChatGPT Codex (OAuth local)**, o
  - **Gateway OpenClaw** local.

---

## 2. Instalación

Clona el repositorio (o descarga y descomprime el ZIP) e instala las dependencias:

```bash
git clone <URL_DEL_REPOSITORIO>
cd wssp-bot
npm install
```

### Actualizar WPPConnect y demás dependencias / repositorios

WhatsApp Web se actualiza con frecuencia, por lo que es recomendable mantener al día `@wppconnect-team/wppconnect` y el resto de paquetes al instalar o si notas fallos al vincular/enviar mensajes:

```bash
# Actualizar dependencias dentro de los rangos de package.json
npm update

# Instalar específicamente la última versión de WPPConnect
npm install @wppconnect-team/wppconnect@latest

# (Opcional) Revisar qué paquetes tienen versiones más recientes
npm outdated
```

> **Nota sobre el modo ChatGPT Codex (`oauth-proxy`, opcional):** si quieres usar el proxy OAuth integrado en lugar de una **OpenAI API Key**, clona también el repositorio complementario [whatsnova-openai-oauth](https://github.com/Robert-InnD/whatsnova-openai-oauth) en la misma carpeta padre que `whatsnova-wssp-bot` (o indica su ruta en la variable de entorno `OAUTH_PROXY_ROOT`) e instala sus dependencias:
> ```bash
> git clone https://github.com/Robert-InnD/whatsnova-openai-oauth.git
> cd whatsnova-openai-oauth
> npm install --omit=dev --legacy-peer-deps
> ```
> Si usas **OpenAI API Key** o **Modo CRM**, no necesitas ese repositorio adicional.

---

## 3. Arrancar el proyecto

En **Windows**, puedes hacer doble clic en `start.bat` o ejecutar desde la terminal:

```bash
npm start
```

El servidor local iniciará y abrirá el panel en:

> **http://127.0.0.1:3000/**

*(El panel escucha únicamente en `127.0.0.1` por seguridad. No lo expongas directamente a Internet.)*

---

## 4. Configuración inicial (primer arranque)

1. **Crear usuario administrador:**
   Al abrir `http://127.0.0.1:3000/` por primera vez, el sistema te pedirá crear la cuenta **Administrador** inicial (usuario y contraseña de mínimo 8 caracteres).
2. **Vincular WhatsApp:**
   En la pantalla **Inicio**, revisa la tarjeta **WhatsApp Web**. Si solicita vinculación, haz clic en **Ver código QR** y escanéalo desde tu teléfono (*WhatsApp → Dispositivos vinculados → Vincular un dispositivo*).
3. **Configurar IA (si usarás el bot automático):**
   Ve a **Automatización** (o haz clic en **Configurar** en la tarjeta **IA ChatGPT** de Inicio), elige tu proveedor (`OpenAI API Key`, `ChatGPT Codex` o `Gateway OpenClaw`), selecciona el modelo y pulsa **Probar respuesta**.
4. **Elegir modo de operación:**
   Desde **Inicio** o la barra superior puedes alternar en cualquier momento entre:
   - **Modo IA Chat BOT:** el asistente responde automáticamente los mensajes entrantes usando tu ficha de negocio, promociones y biblioteca.
   - **Modo CRM:** pausa las respuestas automáticas globales para atención manual en la bandeja.

---

## 5. Roles de usuario

Desde **Usuarios y roles** (solo visible para administradores) puedes crear cuentas adicionales:

- **Administrador (`admin`):** acceso total (conexiones, QR, configuración IA, negocio, promociones, biblioteca, asistente admin, usuarios y auditoría).
- **Agente (`agent`):** atiende conversaciones en la bandeja, envía mensajes/archivos, edita nombres, cambia estados del contacto y pausa/reanuda la IA por chat.
- **Solo lectura (`viewer`):** puede visualizar inicio, conversaciones y catálogo sin modificar ni enviar mensajes.

---

## 6. Datos locales y privacidad

Al clonar desde GitHub, el proyecto arranca completamente limpio. Todo lo que generes en tu equipo queda excluido por `.gitignore` y nunca se sube al repositorio:

- `data/` — Base de datos SQLite (`chat-history.sqlite`), archivos subidos (`uploads/`) y multimedia recibida (`inbound/`).
- `sessions/` — Sesión local de WhatsApp Web.
- `qr/` — Imagen temporal del código QR.
- `config.json` — Configuración local del bot y clave API.

### Cómo reiniciar todo desde cero

Si necesitas limpiar todos tus datos locales para volver a empezar o preparar el equipo para otra cuenta, detén el bot y ejecuta:

```bash
npm run reset
```

*(También puedes pasar `--yes` para omitir la confirmación: `node scripts/reset-local.js --yes`.)*

---

## 7. Comprobaciones

Para verificar sintaxis y ejecutar las pruebas locales:

```bash
npm test
```
