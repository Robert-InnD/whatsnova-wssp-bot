<div align="center">

<img src="public/whatsnova-mark.svg" alt="WhatsNova Logo" width="72" height="72" />

# WhatsNova · Bot de WhatsApp & CRM Local con IA

**Automatización inteligente de WhatsApp Web, CRM en tiempo real, multimedia, llamadas y control por roles desde tu propio equipo.**

![Node.js](https://img.shields.io/badge/Node.js-22.5%2B-339933?style=flat-square&logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5.x-000000?style=flat-square&logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-Local-003B57?style=flat-square&logo=sqlite&logoColor=white)
![WPPConnect](https://img.shields.io/badge/WhatsApp-WPPConnect-25D366?style=flat-square&logo=whatsapp&logoColor=white)
![License](https://img.shields.io/badge/License-ISC-6751f4?style=flat-square)

[📘 Guía de Instalación](GUIA_INSTALACION.md) · [🔌 Proxy OAuth Independiente](https://github.com/Robert-InnD/openai-oauth-proxy) · [🇺🇸 English Version](#-english-version) · [💼 LinkedIn](https://www.linkedin.com/in/robertabantomercado/) · [▶️ YouTube](https://www.youtube.com/@Robert-InnD)

</div>

---

## ✨ ¿Qué es WhatsNova?

**WhatsNova** conecta **WhatsApp Web** con un **panel CRM local** y un **motor de Inteligencia Artificial** (OpenAI API Key, ChatGPT Codex OAuth o OpenClaw Gateway), manteniendo tus conversaciones, archivos y credenciales **100 % en tu propio equipo** mediante SQLite.

---

## 📸 Capturas de pantalla

### 🏠 Panel Principal de Inicio y Conexiones
Verifica de un vistazo el estado de **WhatsApp Web** e **IA ChatGPT**, escanea el QR y alterna entre **Modo IA Chat BOT** y **Modo CRM**.

![Panel de Inicio y Conexiones](docs/screenshots/home.png)

### 💬 Bandeja CRM amplia (estilo WhatsApp Web)
Conversaciones a pantalla completa con etiquetas de estado (*Nuevo*, *En seguimiento*, *Cerrado*), pausa de IA por contacto, respuestas rápidas, notas de voz, documentos, stickers e imágenes con visor ampliado.

![Bandeja CRM de WhatsNova](docs/screenshots/inbox.png)

### 📚 Biblioteca y Conocimiento del Negocio
Sube catálogos en PDF, imágenes y textos de precios o condiciones para que la IA los analice, responda con precisión y envíe archivos reales cuando el cliente los solicite.

![Biblioteca de WhatsNova](docs/screenshots/library.png)

### ⚙️ Automatización, Proveedores IA y Llamadas
Configura el proveedor de IA, modelo, prompt del sistema, rechazo automático de llamadas entrantes y respuesta automática por texto.

![Configuración y Llamadas](docs/screenshots/settings.png)

---

## 🚀 Características principales

- 🔌 **Centro de Conexiones:** verificación en vivo de WhatsApp Web (con modal QR) e IA desde la pantalla de inicio.
- 🤖 **Dos Modos de Operación:**
  - **Modo IA Chat BOT:** responde automáticamente usando la ficha del negocio, promociones activas, textos de conocimiento y archivos analizados (PDF e imágenes).
  - **Modo CRM:** pausa las respuestas automáticas globales para atención manual del equipo.
- ✋ **Control Manual por Contacto:** pausa o reanuda la IA en chats específicos sin afectar al resto de clientes.
- 🖼️ **Multimedia Entrante Completa:** descarga local segura de **imágenes** (con visor modal), **stickers**, **notas de voz / audios**, **videos** y **documentos** directamente en la burbuja del chat.
- 📞 **Gestión de Llamadas Entrantes:** detección de llamadas de voz y videollamadas con registro en el CRM, rechazo automático opcional y respuesta automática configurable.
- 📚 **Biblioteca y Conocimiento:** comparte archivos reales (PDF, imágenes, documentos) por pedido del cliente o manualmente desde el panel.
- 🧠 **Asistente Admin Privado:** búsqueda en historial local y envíos por lotes revisados con confirmación humana (máx. 20 destinatarios).
- 🔐 **Seguridad y Roles (RBAC):** autenticación local con `scrypt`, bloqueo por intentos fallidos, roles (`admin`, `agent`, `viewer`), registro de auditoría y exportación de respaldo en JSON.

---

## ⚡ Inicio rápido

```bash
# 1. Clonar e instalar
git clone https://github.com/Robert-InnD/whatsnova-wssp-bot.git
cd whatsnova-wssp-bot
npm install

# 2. Iniciar en local (o doble clic en start.bat en Windows)
npm start
```

Abre **http://127.0.0.1:3000/**, crea tu usuario **Administrador** inicial y vincula tu WhatsApp escaneando el código QR.

> 📖 Revisa la **[Guía de Instalación completa](GUIA_INSTALACION.md)** para requisitos, actualización de **WPPConnect**, configuración del componente auxiliar independiente **[openai-oauth-proxy](https://github.com/Robert-InnD/openai-oauth-proxy)** y reinicio de datos locales (`npm run reset`).

---

## 🧪 Comprobaciones

```bash
npm test
```

Ejecuta verificación de sintaxis (`npm run check`) y las pruebas locales de mensajería, multimedia, llamadas, base de conocimiento, roles y aislamiento de credenciales.

---

## 👨‍💻 Autor y Redes

Desarrollado por **Robert Francisco Abanto Mercado**

- 💼 **LinkedIn:** [Robert Francisco Abanto Mercado](https://www.linkedin.com/in/robertabantomercado/)
- ▶️ **YouTube:** [Robert InnD](https://www.youtube.com/@Robert-InnD)
- 📧 **Contacto:** robertabmerc@gmail.com

---

# 🇺🇸 English Version

<div align="center">

## WhatsNova · AI-Powered Local WhatsApp Bot & CRM

**Smart WhatsApp Web automation, real-time CRM, rich media & call handling, role-based access control, and local AI running on your own machine.**

[📘 Installation Guide (ES)](GUIA_INSTALACION.md) · [🔌 Standalone OAuth Proxy](https://github.com/Robert-InnD/openai-oauth-proxy) · [🇪🇸 Versión en Español](#-qué-es-whatsnova) · [💼 LinkedIn](https://www.linkedin.com/in/robertabantomercado/) · [▶️ YouTube](https://www.youtube.com/@Robert-InnD)

</div>

---

## ✨ What is WhatsNova?

**WhatsNova** connects **WhatsApp Web** with a **local CRM dashboard** and an **AI engine** (OpenAI API Key, ChatGPT Codex OAuth, or OpenClaw Gateway), keeping all your conversations, media files, and credentials **100% local on your machine** using SQLite.

---

## 📸 Screenshots

### 🏠 Home & Connection Hub
Check **WhatsApp Web** and **ChatGPT AI** connection status at a glance, scan the QR code, and switch between **AI Chat BOT Mode** and **CRM Mode**.

![Home and Connections](docs/screenshots/home-en.png)

### 💬 Wide CRM Inbox (WhatsApp Web-style)
Full-width conversation workspace with contact status tags (*New*, *Follow-up*, *Closed*), per-contact AI pause, quick replies, voice note player, document downloads, stickers, and image lightbox viewer.

![WhatsNova CRM Inbox](docs/screenshots/inbox-en.png)

### 📚 Media Library & Business Knowledge
Upload PDF catalogs, images, pricing, and service terms so the AI can analyze them, answer accurately, and send real files upon customer request.

![WhatsNova Library](docs/screenshots/library-en.png)

### ⚙️ Automation, AI Providers & Incoming Calls
Configure your AI provider, model, system prompt, automatic rejection of incoming calls, and customizable call auto-reply messages.

![Settings and Calls](docs/screenshots/settings-en.png)

---

## 🚀 Key Features

- 🔌 **Connection Hub:** live status checks for WhatsApp Web (with QR modal) and AI directly from the Home screen.
- 🤖 **Two Operating Modes:**
  - **AI Chat BOT Mode:** automatically replies using your business profile, active promotions, knowledge base, and analyzed files (PDFs & images).
  - **CRM Mode:** pauses global auto-replies for direct human support.
- ✋ **Per-Contact AI Handoff:** pause or resume AI for individual chats without affecting other customers.
- 🖼️ **Full Inbound Media Support:** secure local download & inline rendering for **images** (with zoom modal), **stickers**, **voice notes / audio**, **videos**, and **documents**.
- 📞 **Incoming Call Management:** detects incoming voice and video calls, logs them in the CRM thread, optionally auto-rejects calls, and sends a configurable text reply.
- 📚 **Media Library & Knowledge Base:** automatically or manually send real files (PDFs, images, documents) from your library.
- 🧠 **Private Admin Assistant:** local message search and human-reviewed batch messaging (up to 20 recipients).
- 🔐 **Security & Role-Based Access (RBAC):** local `scrypt` authentication, account lockout protection, roles (`admin`, `agent`, `viewer`), audit log, and JSON backup export.

---

## ⚡ Quick Start

```bash
# 1. Clone and install
git clone https://github.com/Robert-InnD/whatsnova-wssp-bot.git
cd whatsnova-wssp-bot
npm install

# 2. Start locally (or double-click start.bat on Windows)
npm start
```

Open **http://127.0.0.1:3000/**, create your initial **Admin** account, and link WhatsApp by scanning the QR code.

> 📖 For **ChatGPT Codex (`oauth-proxy`)** mode, also clone the standalone companion repo **[openai-oauth-proxy](https://github.com/Robert-InnD/openai-oauth-proxy)** alongside `whatsnova-wssp-bot` (or set `OAUTH_PROXY_ROOT`) and run `npm install --omit=dev --legacy-peer-deps`. If you use an **OpenAI API Key** or **CRM Mode**, you don't need the companion repo.

---

## 🧪 Checks & Tests

```bash
npm test
```

Runs syntax verification (`npm run check`) and local unit tests covering message batching, media & sticker handling, call handling, knowledge base, RBAC, and OAuth credential isolation.

---

## 👨‍💻 Author & Links

Developed by **Robert Francisco Abanto Mercado**

- 💼 **LinkedIn:** [Robert Francisco Abanto Mercado](https://www.linkedin.com/in/robertabantomercado/)
- ▶️ **YouTube:** [Robert InnD](https://www.youtube.com/@Robert-InnD)
- 📧 **Contact:** robertabmerc@gmail.com
