const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const state = {
  user: null,
  authInitialized: false,
  conversations: [],
  selectedContact: null,
  selectedConversation: null,
  media: [],
  mediaPoll: null,
  knowledge: [],
  pendingAttachment: null,
  promotions: [],
  admin: { search: null, messages: [], selected: new Set(), job: null, review: null, polling: null },
  config: null,
  activeView: 'home',
  conversationFilter: 'all', // 'all' | 'clients' | 'ai' | 'follow_up' | 'paused'
  renderedContact: null,
  renderedMessagesKey: '',
  soundEnabled: true,
  lastKnownMessageCount: 0
};

const viewMeta = {
  home: ['PANEL PRINCIPAL', 'Inicio y conexiones'],
  inbox: ['CENTRO DE MENSAJES', 'Bandeja de entrada'],
  business: ['FICHA COMERCIAL', 'Mi negocio'],
  campaigns: ['CAMPAÑAS ACTIVAS', 'Promociones'],
  media: ['RECURSOS DEL NEGOCIO', 'Biblioteca'],
  admin: ['ASISTENTE PRIVADO', 'Asistente admin'],
  users: ['CONTROL DE ACCESO', 'Usuarios y roles'],
  settings: ['AUTOMATIZACIÓN', 'Asistente de WhatsApp']
};

const businessTemplates = {
  academy: {
    name: 'Academia Preuniversitaria Nobel',
    category: 'Educación y Preparación Preuniversitaria',
    description: 'Academia líder en preparación para exámenes de admisión UNI, San Marcos, Callao y universidades nacionales. Ciclos Semestral, Anual e Intensivo con simulacros semanales tipo admisión.',
    phone: '+51 987 654 321',
    email: 'admision@nobelpreuniversitario.edu.pe',
    address: 'Av. Universitaria 1234, Lima',
    website: 'https://nobelpreuniversitario.edu.pe',
    hours: 'Lunes a Sábado: 7:30 a. m. – 8:00 p. m.'
  },
  cafe: {
    name: 'Café & Bistro Aurora',
    category: 'Cafetería de Especialidad y Pastelería',
    description: 'Café de especialidad peruano de origen Cuzco y Cajamarca, postres artesanales, desayunos ejecutivos y delivery en la zona.',
    phone: '+51 912 345 678',
    email: 'contacto@cafeaurora.pe',
    address: 'Calle Las Flores 450, Miraflores',
    website: 'https://cafeaurora.pe/carta',
    hours: 'Lunes a Domingo: 8:00 a. m. – 9:30 p. m.'
  },
  store: {
    name: 'Innova Store Perú',
    category: 'Comercio Electrónico y Tecnología',
    description: 'Tienda de tecnología, accesorios para celulares, gadgets y oficina. Envíos express a todo el país y garantía de 12 meses.',
    phone: '+51 999 888 777',
    email: 'ventas@innovastore.pe',
    address: 'Av. República de Panamá 2340',
    website: 'https://innovastore.pe',
    hours: 'Lunes a Viernes: 9:00 a. m. – 7:00 p. m. | Sáb: 9:00 a. m. – 2:00 p. m.'
  },
  services: {
    name: 'Soluciones Digitales & Marketing',
    category: 'Agencia de Marketing Digital y Consultoría',
    description: 'Diseño web, chatbots con inteligencia artificial para WhatsApp, pauta digital en Meta y Google Ads, y gestión comercial automatizada para PyMEs.',
    phone: '+51 955 444 333',
    email: 'hola@solucionesdigitales.pe',
    address: 'Centro Empresarial Juan de Arona, Torre B',
    website: 'https://solucionesdigitales.pe',
    hours: 'Lunes a Viernes: 9:00 a. m. – 6:00 p. m.'
  }
};

function escapeHtml(value = '') {
  const element = document.createElement('div');
  element.textContent = String(value);
  return element.innerHTML;
}

function initials(contact = '') {
  const value = String(contact).replace(/@.+$/, '').trim();
  const words = value.split(/\s+/).filter(Boolean);
  if (words.some(word => /\p{L}/u.test(word))) {
    return (words.length > 1 ? words.slice(0, 2).map(word => [...word][0]).join('') : [...value].slice(0, 2).join('')).toUpperCase();
  }
  return (value.replace(/[^0-9]/g, '').slice(-2) || '?').toUpperCase();
}

function displayContact(contact = '') {
  return String(contact).replace(/@c\.us$/i, '').replace(/@lid$/i, '') || 'Contacto';
}

function truncate(value = '', length = 64) {
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}

function timeLabel(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  return sameDay
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString([], { day: '2-digit', month: 'short' });
}

function fullDateLabel(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function fileSize(bytes) {
  const size = Number(bytes || 0);
  if (size < 1024) return `${size} B`;
  if (size < 1024 ** 2) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 ** 2).toFixed(1)} MB`;
}

function playNotificationSound() {
  if (!state.soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.08); // A5
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.32);
  } catch (_) {}
}

function showToast(message, isError = false) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.toggle('error', isError);
  toast.classList.add('show');
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove('show'), 3800);
}

async function api(url, options = {}) {
  const response = await fetch(url, options);
  const type = response.headers.get('content-type') || '';
  const body = type.includes('application/json') ? await response.json() : { error: await response.text() };
  if (response.status === 401 && body.authRequired && !url.startsWith('/api/auth/')) {
    state.user = null;
    showAuthOverlay(Boolean(body.initialized));
  }
  if (!response.ok) throw new Error(body.error || `Error ${response.status}`);
  return body;
}

function isAdmin() { return state.user?.role === 'admin'; }
function canOperateCrm() { return ['admin', 'agent'].includes(state.user?.role); }

function showAuthOverlay(initialized) {
  state.authInitialized = initialized;
  const overlay = $('#authOverlay');
  if (!overlay) return;
  overlay.hidden = false;
  $('#authTitle').textContent = initialized ? 'Iniciar sesión' : 'Crear administrador inicial';
  $('#authSubtitle').textContent = initialized
    ? 'Ingresa con tu cuenta para acceder al panel.'
    : 'Configura la primera cuenta de administrador para proteger el acceso a WhatsNova.';
  $('#authDisplayNameWrap').hidden = initialized;
  $('#authSubmitButton').textContent = initialized ? 'Entrar' : 'Crear cuenta y entrar';
  $('#authPassword').setAttribute('autocomplete', initialized ? 'current-password' : 'new-password');
  $('#authError').hidden = true;
}

function applyRolePermissions() {
  const admin = isAdmin();
  const operate = canOperateCrm();
  $$('[data-role="admin"]').forEach(el => {
    el.hidden = !admin;
  });
  const userCard = $('#sidebarUserCard');
  if (userCard) {
    userCard.hidden = !state.user;
    if (state.user) {
      $('#sidebarUserName').textContent = state.user.displayName || state.user.username;
      $('#sidebarUserRole').textContent = state.user.roleLabel || state.user.role;
    }
  }
  if (!operate) {
    $('#composerMessage').disabled = true;
    $('#sendButton').disabled = true;
    $('#editContactNameButton').disabled = true;
    $('#toggleContactAiButton').disabled = true;
    $('#contactStatusSelect').disabled = true;
  }
  $$('.mode-btn, .mode-card').forEach(btn => {
    btn.disabled = !admin;
  });
  if (!admin && ['admin', 'users', 'settings'].includes(state.activeView)) {
    setView('home');
  }
}

function renderOperationMode() {
  const mode = state.config?.operationMode === 'crm' || (state.config && !state.config.aiEnabled && state.config.operationMode !== 'ai_bot')
    ? 'crm'
    : (state.config?.operationMode || (state.config?.aiEnabled ? 'ai_bot' : 'crm'));
  $$('.mode-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.mode === mode));
  $$('.mode-card').forEach(card => card.classList.toggle('active', card.dataset.mode === mode));
}

async function setOperationMode(mode) {
  if (!isAdmin()) return showToast('Solo un administrador puede cambiar el modo operativo.', true);
  try {
    const data = await api('/api/mode', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode })
    });
    state.config = data.config;
    renderOperationMode();
    await fetchOAuthStatus();
    showToast(mode === 'ai_bot' ? 'Modo IA Chat BOT activado.' : 'Modo CRM activado (IA en pausa global).');
  } catch (error) {
    showToast(error.message, true);
  }
}

async function loadUsersAndAudit() {
  if (!isAdmin()) return;
  try {
    const [usersData, auditData] = await Promise.all([api('/api/users'), api('/api/audit?limit=40')]);
    const list = $('#usersList');
    if (list) {
      list.innerHTML = (usersData.users || []).map(u => `
        <div class="user-row ${u.active ? '' : 'is-inactive'}" data-user-id="${u.id}">
          <div class="user-row-info">
            <strong>${escapeHtml(u.displayName)} <small>@${escapeHtml(u.username)}</small></strong>
            <span class="user-row-meta">${escapeHtml(u.roleLabel)}${u.active ? '' : ' · Desactivado'}</span>
          </div>
          <div class="user-row-actions">
            <select class="user-role-select" data-user-id="${u.id}" aria-label="Rol de ${escapeHtml(u.username)}">
              <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option>
              <option value="agent" ${u.role === 'agent' ? 'selected' : ''}>Agente</option>
              <option value="viewer" ${u.role === 'viewer' ? 'selected' : ''}>Lectura</option>
            </select>
            <button type="button" class="secondary-button btn-sm user-toggle-btn" data-user-id="${u.id}" data-active="${u.active ? '1' : '0'}">${u.active ? 'Desactivar' : 'Activar'}</button>
          </div>
        </div>
      `).join('') || '<p class="admin-empty">Sin usuarios registrados.</p>';

      $$('.user-role-select').forEach(sel => sel.addEventListener('change', async () => {
        try {
          await api(`/api/users/${sel.dataset.userId}`, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role: sel.value })
          });
          showToast('Rol actualizado.');
          await loadUsersAndAudit();
        } catch (error) { showToast(error.message, true); await loadUsersAndAudit(); }
      }));
      $$('.user-toggle-btn').forEach(btn => btn.addEventListener('click', async () => {
        const nextActive = btn.dataset.active !== '1';
        try {
          await api(`/api/users/${btn.dataset.userId}`, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ active: nextActive })
          });
          showToast(nextActive ? 'Usuario activado.' : 'Usuario desactivado.');
          await loadUsersAndAudit();
        } catch (error) { showToast(error.message, true); }
      }));
    }
    const audit = $('#auditLogList');
    if (audit) {
      audit.innerHTML = (auditData.entries || []).map(entry => `
        <div class="audit-row">
          <span class="audit-action">${escapeHtml(entry.action)}</span>
          <span class="audit-user">@${escapeHtml(entry.username)}</span>
          <span class="audit-detail">${escapeHtml(entry.detail || '—')}</span>
          <time>${escapeHtml(timeLabel(entry.created_at))}</time>
        </div>
      `).join('') || '<p class="admin-empty">Sin eventos todavía.</p>';
    }
  } catch (error) {
    showToast(`No se pudieron cargar usuarios: ${error.message}`, true);
  }
}

function setView(viewName) {
  state.activeView = viewName;
  $$('.nav-item').forEach(button => {
    const active = button.dataset.viewTarget === viewName;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  $$('.view').forEach(view => view.classList.toggle('active', view.id === `view-${viewName}`));
  const [kicker, title] = viewMeta[viewName] || viewMeta.home;
  $('#viewKicker').textContent = kicker;
  $('#viewTitle').textContent = title;

  if (viewName === 'home') { fetchStatus(); fetchOAuthStatus(); renderOperationMode(); }
  if (viewName === 'inbox' && state.selectedContact) { scrollThreadToBottom($('#messageThread')); }
  if (viewName === 'business') loadBusinessProfile();
  if (viewName === 'campaigns') loadPromotions();
  if (viewName === 'media') { loadMedia(); loadKnowledge(); }
  if (viewName === 'admin') loadAdminSession();
  if (viewName === 'users') loadUsersAndAudit();
  if (viewName === 'settings') loadSettings();
}

function renderConversations() {
  const search = $('#conversationSearch').value.trim().toLowerCase();
  const filter = state.conversationFilter || 'all';

  const filtered = state.conversations.filter(conversation => {
    const haystack = `${conversation.name || ''} ${conversation.contact} ${conversation.last_message}`.toLowerCase();
    const matchesSearch = haystack.includes(search);
    if (!matchesSearch) return false;

    if (filter === 'clients') {
      return conversation.last_role === 'user';
    }
    if (filter === 'ai') {
      return conversation.last_role === 'assistant';
    }
    if (filter === 'follow_up') {
      return conversation.status === 'follow_up';
    }
    if (filter === 'paused') {
      return Boolean(conversation.ai_paused);
    }
    return true;
  });

  $('#conversationCount').textContent = `${state.conversations.length} contacto${state.conversations.length === 1 ? '' : 's'}`;
  $('#navConversationCount').textContent = state.conversations.length;

  if (!filtered.length) {
    $('#conversationList').innerHTML = '<div class="empty-list">No se encontraron conversaciones con este filtro.</div>';
    return;
  }

  const statusLabels = { new: 'Nuevo', follow_up: 'Seguimiento', closed: 'Cerrado' };
  $('#conversationList').innerHTML = filtered.map(conversation => {
    const badges = [
      conversation.ai_paused ? '<span class="mini-badge paused">IA pausada</span>' : '',
      conversation.status && conversation.status !== 'new' ? `<span class="mini-badge status-${escapeHtml(conversation.status)}">${escapeHtml(statusLabels[conversation.status] || conversation.status)}</span>` : ''
    ].filter(Boolean).join('');
    return `
    <button class="conversation-item ${conversation.contact === state.selectedContact ? 'active' : ''}" data-contact="${escapeHtml(conversation.contact)}">
      <span class="contact-avatar">${escapeHtml(initials(conversation.name || conversation.contact))}</span>
      <span class="conversation-main">
        <span class="conversation-name-line">
          <strong>${escapeHtml(conversation.name || displayContact(conversation.contact))}</strong>
          <time>${escapeHtml(timeLabel(conversation.last_message_at))}</time>
        </span>
        <span class="conversation-preview">${conversation.last_role === 'assistant' ? '🤖 ' : ''}${escapeHtml(previewText(conversation.last_message || ''))}</span>
        ${badges ? `<span class="conversation-badges">${badges}</span>` : ''}
      </span>
    </button>
  `;
  }).join('');

  $$('.conversation-item').forEach(button => button.addEventListener('click', () => selectConversation(button.dataset.contact)));
}

function renderSelectedContact(messages = []) {
  const conversation = state.selectedConversation;
  const selected = Boolean(state.selectedContact);
  const name = selected ? (conversation?.name || displayContact(state.selectedContact)) : 'Nuevo mensaje';
  $('#chatAvatar').textContent = selected ? initials(name) : '+';
  $('#chatContactName').textContent = name;
  $('#chatContactMeta').textContent = selected
    ? `${conversation?.message_count || messages.length || 0} mensajes en el historial local`
    : 'Escribe un número de WhatsApp para iniciar la conversación';
  $('#inspectorAvatar').textContent = selected ? initials(name) : '?';
  $('#inspectorName').textContent = selected ? name : 'Sin contacto';
  $('#inspectorContact').textContent = selected ? state.selectedContact : '—';
  $('#inspectorMessageCount').textContent = selected ? (conversation?.message_count || messages.length || 0) : '—';
  $('#copyContactButton').disabled = !selected;
  $('#editContactNameButton').disabled = !selected;
  const aiPaused = Boolean(conversation?.ai_paused);
  const toggleAiBtn = $('#toggleContactAiButton');
  if (toggleAiBtn) {
    toggleAiBtn.disabled = !selected;
    toggleAiBtn.textContent = aiPaused ? 'Reanudar IA' : 'Pausar IA';
    toggleAiBtn.classList.toggle('is-paused', aiPaused);
  }
  const statusSelect = $('#contactStatusSelect');
  if (statusSelect) {
    statusSelect.disabled = !selected;
    statusSelect.value = selected ? (conversation?.status || 'new') : 'new';
  }
  $('#btnSendPromoToChat').disabled = !selected;
  $('#recipientWrap').classList.toggle('show', !selected);
  $('#composerRecipient').value = selected ? state.selectedContact : $('#composerRecipient').value;
  $('#composerMessage').disabled = false;
  $('#sendButton').disabled = false;
}

function detectInlineBase64Image(content) {
  const text = String(content || '').trim();
  if (text.length < 100) return null;
  if (/^\/9j\/[A-Za-z0-9+/=\r\n]+$/.test(text)) return `data:image/jpeg;base64,${text.replace(/\s+/g, '')}`;
  if (/^iVBORw0KGgo[A-Za-z0-9+/=\r\n]+$/.test(text)) return `data:image/png;base64,${text.replace(/\s+/g, '')}`;
  if (/^R0lGOD[A-Za-z0-9+/=\r\n]+$/.test(text)) return `data:image/gif;base64,${text.replace(/\s+/g, '')}`;
  if (/^UklGR[A-Za-z0-9+/=\r\n]+$/.test(text)) return `data:image/webp;base64,${text.replace(/\s+/g, '')}`;
  return null;
}

function previewText(content) {
  if (detectInlineBase64Image(content)) return '📷 Imagen';
  return truncate(content || '');
}

function renderMediaAttachment(message) {
  if (!message.media_url) {
    const dataUri = detectInlineBase64Image(message.content);
    if (!dataUri) return '';
    return `<div class="bubble-media image"><button type="button" class="media-zoom-btn" data-zoom-src="${dataUri}" data-zoom-name="Imagen recibida"><img src="${dataUri}" alt="Imagen recibida"></button></div>`;
  }
  const url = escapeHtml(message.media_url);
  const name = escapeHtml(message.media_name || 'Archivo');
  const type = String(message.media_type || '').toLowerCase();
  if (type === 'sticker') {
    return `<div class="bubble-media sticker"><button type="button" class="media-zoom-btn" data-zoom-src="${url}" data-zoom-name="Sticker recibido"><img src="${url}" alt="Sticker recibido"></button></div>`;
  }
  if (type === 'image') {
    return `<div class="bubble-media image"><button type="button" class="media-zoom-btn" data-zoom-src="${url}" data-zoom-name="${name}"><img src="${url}" alt="${name}"></button></div>`;
  }
  if (type === 'ptt' || type === 'audio') {
    return `<div class="bubble-media audio"><audio controls preload="none" src="${url}"></audio></div>`;
  }
  if (type === 'video') {
    return `<div class="bubble-media video"><video controls preload="metadata" src="${url}"></video></div>`;
  }
  return `<div class="bubble-media document"><a href="${url}" target="_blank" rel="noopener" download="${name}">📄 <span>${name}</span> <b>Descargar</b></a></div>`;
}

function openImageViewer(src, name = 'Imagen recibida') {
  const dialog = $('#imageViewerDialog');
  const img = $('#imageViewerImg');
  const title = $('#imageViewerTitle');
  const dl = $('#imageViewerDownload');
  if (!dialog || !img) return;
  img.src = src;
  img.alt = name;
  title.textContent = name;
  dl.href = src;
  dl.download = name.includes('.') ? name : 'imagen.jpg';
  if (!dialog.open) dialog.showModal();
}

const MEDIA_BADGE_MAP = {
  sticker: { icon: '🧩', label: 'Sticker', prefix: /^\[Sticker recibido\]\s*/i },
  image: { icon: '🖼️', label: 'Imagen', prefix: /^\[Imagen recibida\]\s*/i },
  ptt: { icon: '🎤', label: 'Nota de voz', prefix: /^\[Nota de voz recibida\]\s*/i },
  audio: { icon: '🎵', label: 'Audio', prefix: /^\[Audio recibido\]\s*/i },
  video: { icon: '🎬', label: 'Video', prefix: /^\[Video recibido\]\s*/i },
  document: { icon: '📄', label: 'Documento', prefix: /^\[Documento recibido\]\s*/i },
  call: { icon: '📞', label: 'Llamada', prefix: /^\[Llamada entrante\]\s*/i },
  videocall: { icon: '📹', label: 'Videollamada', prefix: /^\[Videollamada entrante\]\s*/i }
};

function getMediaBadgeAndCaption(message) {
  const type = String(message.media_type || '').toLowerCase();
  const content = String(message.content || '');
  if (MEDIA_BADGE_MAP[type]) {
    const info = MEDIA_BADGE_MAP[type];
    const caption = type === 'document' && message.media_name && content.replace(info.prefix, '').trim() === message.media_name
      ? ''
      : content.replace(info.prefix, '').trim();
    return { badge: `${info.icon} ${info.label}`, caption };
  }
  if (!message.media_url && detectInlineBase64Image(content)) {
    return { badge: '🖼️ Imagen', caption: '' };
  }
  for (const info of Object.values(MEDIA_BADGE_MAP)) {
    if (info.prefix.test(content)) {
      return { badge: `${info.icon} ${info.label}`, caption: content.replace(info.prefix, '').trim() };
    }
  }
  return { badge: '', caption: content };
}

function scrollThreadToBottom(thread) {
  thread.scrollTop = thread.scrollHeight;
  window.requestAnimationFrame(() => {
    thread.scrollTop = thread.scrollHeight;
  });
}

function formatBubbleText(text) {
  let html = escapeHtml(text || '');
  html = html.replace(/\*\*([^\n*](?:[^\n]*?[^\n*])?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(^|[\s(>])\*([^\s*][^\n*]*?)\*(?=[\s.,;:!?)]|$)/gm, '$1<strong>$2</strong>');
  html = html.replace(/(^|[\s(>])_([^\s_][^\n_]*?)_(?=[\s.,;:!?)]|$)/gm, '$1<em>$2</em>');
  return html;
}

function renderMessages(messages) {
  if (!state.selectedContact) return;
  const thread = $('#messageThread');
  const key = JSON.stringify(messages);
  const sameContact = state.renderedContact === state.selectedContact;
  if (sameContact && state.renderedMessagesKey === key) return;
  const previousScroll = thread.scrollTop;
  const shouldFollow = !sameContact || thread.scrollHeight - thread.clientHeight - previousScroll < 80;
  state.renderedContact = state.selectedContact;
  state.renderedMessagesKey = key;
  if (!messages.length) {
    thread.innerHTML = '<div class="empty-chat"><div class="empty-illustration">☏</div><h3>Aún no hay mensajes</h3><p>Envía el primer mensaje desde el cuadro inferior.</p></div>';
    return;
  }
  thread.innerHTML = messages.map(message => {
    const isAssistant = message.role === 'assistant';
    const isAi = isAssistant && (message.content.includes('🤖') || message.is_ai);
    const tagClass = isAi ? 'ai' : (isAssistant ? 'agent' : 'client');
    const tagLabel = isAi ? '🤖 IA' : (isAssistant ? '👤 Tú' : '📩 Cliente');
    const mediaHtml = renderMediaAttachment(message);
    const { badge, caption } = getMediaBadgeAndCaption(message);

    return `
      <div class="message-row ${isAssistant ? 'assistant' : 'user'}">
        <div class="message-bubble">
          <div class="message-bubble-header">
            <span class="message-role-tag ${tagClass}">${tagLabel}</span>
            ${badge ? `<span class="message-media-tag">${badge}</span>` : ''}
          </div>
          ${mediaHtml}
          ${caption ? `<div class="message-content">${formatBubbleText(caption)}</div>` : ''}
          <time>${escapeHtml(fullDateLabel(message.created_at))} ${isAssistant ? '✓✓' : ''}</time>
        </div>
      </div>
    `;
  }).join('');
  if (shouldFollow) {
    scrollThreadToBottom(thread);
    thread.querySelectorAll('img').forEach(img => {
      if (!img.complete) {
        img.addEventListener('load', () => scrollThreadToBottom(thread), { once: true });
      }
    });
  } else {
    thread.scrollTop = previousScroll;
  }
}

async function loadConversations() {
  try {
    const data = await api('/api/crm/overview');
    const previousConversations = state.conversations;
    state.conversations = data.conversations || [];
    $('#metricContacts').textContent = data.stats?.contacts || 0;
    $('#metricMessages').textContent = data.stats?.messages || 0;
    $('#metricIncoming').textContent = data.stats?.incoming || 0;

    // Detectar si entró un mensaje nuevo para alertar con sonido
    const totalCount = Number(data.stats?.messages || 0);
    if (state.lastKnownMessageCount > 0 && totalCount > state.lastKnownMessageCount) {
      playNotificationSound();
    }
    state.lastKnownMessageCount = totalCount;

    if (state.selectedContact && !state.conversations.some(item => item.contact === state.selectedContact)) {
      state.selectedContact = null;
      state.selectedConversation = null;
    }
    if (state.selectedContact) {
      state.selectedConversation = state.conversations.find(item => item.contact === state.selectedContact);
      renderSelectedContact();
    }
    renderConversations();
    if (!state.selectedContact && state.conversations.length) {
      await selectConversation(state.conversations[0].contact);
    }
  } catch (error) {
    console.error('No se pudieron cargar las conversaciones:', error);
  }
}

async function selectConversation(contact) {
  state.selectedContact = contact;
  state.selectedConversation = state.conversations.find(item => item.contact === contact) || { contact, message_count: 0 };
  renderConversations();
  renderSelectedContact();
  try {
    const data = await api(`/api/crm/conversations/${encodeURIComponent(contact)}/messages?limit=200`);
    if (state.selectedContact !== contact) return;
    renderSelectedContact(data.messages || []);
    renderMessages(data.messages || []);
  } catch (error) {
    showToast(`No se pudo abrir la conversación: ${error.message}`, true);
  }
}

function startNewConversation() {
  state.selectedContact = null;
  state.selectedConversation = null;
  state.renderedContact = null;
  state.renderedMessagesKey = '';
  renderConversations();
  $('#messageThread').innerHTML = '<div class="empty-chat"><div class="empty-illustration">✎</div><h3>Nuevo mensaje</h3><p>Ingresa un número con código de país (ej. 51987654321) o selecciona un contacto.</p></div>';
  $('#composerRecipient').value = '';
  renderSelectedContact([]);
  $('#composerRecipient').focus();
}

async function sendComposerMessage(event) {
  event.preventDefault();
  const to = state.selectedContact || $('#composerRecipient').value.trim();
  const message = $('#composerMessage').value.trim();
  if (!to || (!message && !state.pendingAttachment)) return showToast('Indica un contacto y escribe un mensaje o adjunta un archivo.', true);
  const button = $('#sendButton');
  button.disabled = true;
  try {
    const response = await api('/api/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to, message, mediaId: state.pendingAttachment?.id ?? null })
    });
    $('#composerMessage').value = '';
    setPendingAttachment(null);
    autoGrowComposer();
    await loadConversations();
    await selectConversation(response.recipient || to);
    showToast('Mensaje enviado y guardado.');
  } catch (error) {
    showToast(`No se pudo enviar: ${error.message}`, true);
  } finally {
    button.disabled = false;
  }
}

function autoGrowComposer() {
  const textarea = $('#composerMessage');
  textarea.style.height = 'auto';
  textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
}

function openQrModal() {
  $('#qrModal').hidden = false;
}

function closeQrModal() {
  $('#qrModal').hidden = true;
}

function updateQrVisuals(data) {
  const isQr = data.status === 'QRCODE';
  const qrImgSrc = isQr ? (data.qrBase64 || '') : '';

  const banner = $('#qrAlertBanner');
  if (banner) banner.hidden = !isQr;

  const btnViewQr = $('#btnViewQrFromCard');
  if (btnViewQr) btnViewQr.style.display = isQr ? 'inline-block' : 'none';

  const modalImg = $('#modalQrImage');
  const modalLoading = $('#modalQrLoading');
  if (qrImgSrc && modalImg) {
    modalImg.src = qrImgSrc;
    modalImg.style.display = 'block';
    if (modalLoading) modalLoading.style.display = 'none';
  } else if (modalLoading) {
    modalLoading.style.display = 'block';
    if (modalImg) modalImg.style.display = 'none';
  }
}

async function fetchStatus() {
  try {
    const data = await api('/api/status');
    const connected = data.status === 'CONNECTED' && data.clientReady;
    const badge = $('#connectionBadge');
    badge.className = `connection-pill ${connected ? 'status-connected' : 'status-disconnected'}`;
    $('#connectionText').textContent = connected ? 'WhatsApp conectado' : (data.status === 'QRCODE' ? 'Escanea el QR 📱' : 'WhatsApp desconectado');
    $('#whatsappStatusTitle').textContent = connected ? 'WhatsApp conectado' : 'WhatsApp requiere vinculación';
    $('#whatsappStatusText').textContent = connected
      ? (data.userPhone ? `Sesión vinculada: +${data.userPhone}` : 'Tu sesión de WhatsApp está lista para responder.')
      : data.lastError || (data.status === 'INITIALIZING' ? 'Conectando con WhatsApp…' : data.status === 'QRCODE' ? 'Escanea el código QR con tu teléfono.' : 'Reintenta la conexión de WhatsApp.');
    $('#btnReconnectWhatsApp').style.display = ['ERROR', 'DISCONNECTED'].includes(data.status) ? 'inline-block' : 'none';
    $('#connectionIcon').textContent = connected ? '✓' : '◌';
    
    const qr = $('#qrImage');
    if (!connected && data.status === 'QRCODE' && data.qrBase64) {
      qr.src = data.qrBase64;
      qr.hidden = false;
    } else {
      qr.hidden = true;
    }

    updateQrVisuals(data);

    const homeWaBadge = $('#homeWaBadge');
    const homeWaDetail = $('#homeWaDetail');
    const homeWaQr = $('#homeWaQrButton');
    if (homeWaBadge && homeWaDetail) {
      homeWaBadge.className = `conn-state-pill ${connected ? 'ok' : (data.status === 'QRCODE' ? 'warn' : 'off')}`;
      homeWaBadge.textContent = connected ? 'Conectado' : (data.status === 'QRCODE' ? 'Requiere QR' : (data.status === 'INITIALIZING' ? 'Conectando…' : 'Desconectado'));
      homeWaDetail.textContent = connected
        ? (data.userPhone ? `Número vinculado: +${data.userPhone}` : 'Sesión lista para enviar y recibir mensajes.')
        : (data.lastError || (data.status === 'QRCODE' ? 'Escanea el código QR para vincular tu WhatsApp.' : 'Presiona Conectar / Reintentar para iniciar la sesión.'));
      if (homeWaQr) homeWaQr.hidden = !isAdmin() || data.status !== 'QRCODE';
    }
  } catch (error) {
    console.error('No se pudo consultar WhatsApp:', error);
  }
}

async function fetchOAuthStatus() {
  try {
    const data = await api('/api/openclaw/status');
    const active = data.profiles?.[0];
    const online = Boolean(data.gateway?.isRunning);
    const provider = state.config?.provider || 'oauth-proxy';

    if (provider === 'openai-api') {
      const hasKey = Boolean(state.config?.hasApiKey);
      $('#sidebarAiState').textContent = hasKey ? 'OpenAI Directo (Listo)' : 'Falta API Key';
      $('#metricAi').textContent = hasKey ? 'Activa' : 'Sin clave';
      $('#proxyState').textContent = 'API OpenAI';
      $('#proxyDetail').textContent = hasKey ? 'Clave API conectada' : 'Configura tu API Key';
      $('#proxyDot').classList.toggle('is-online', hasKey);
      const hb = $('#homeAiBadge'); const hd = $('#homeAiDetail');
      if (hb && hd) {
        hb.className = `conn-state-pill ${hasKey ? 'ok' : 'warn'}`;
        hb.textContent = hasKey ? 'API lista' : 'Falta API Key';
        hd.textContent = hasKey ? `Proveedor: OpenAI API · Modelo: ${state.config?.model || 'gpt-4o-mini'}` : 'Agrega tu clave API en Configuración para conectar.';
      }
      return;
    }

    const aiError = data.aiHealth?.error;
    const verified = Boolean(data.aiHealth?.verified);
    $('#sidebarAiState').textContent = aiError ? 'Requiere atención' : verified ? 'Respuesta verificada' : 'Sesión sin verificar';
    $('#metricAi').textContent = !state.config?.aiEnabled ? 'Pausada' : aiError ? 'Revisar' : verified ? 'Activa' : 'Sin probar';
    $('#accountEmail').textContent = active?.status === 'ok' ? `Sesión local: ${active.email || 'cuenta detectada'}` : 'Sesión no disponible';
    $('#gatewayText').textContent = aiError || (online ? 'Sesión detectada; verifica con Probar respuesta' : 'Conexión local detenida');
    $('#proxyDot').classList.toggle('is-online', online && verified && !aiError);
    $('#proxyState').textContent = aiError ? 'IA requiere atención' : verified ? 'IA verificada' : 'IA sin verificar';
    $('#proxyDetail').textContent = aiError || (online ? 'Usa Probar respuesta para verificar la IA' : 'Revisa la sesión local de Codex');
    const hb = $('#homeAiBadge'); const hd = $('#homeAiDetail');
    if (hb && hd) {
      hb.className = `conn-state-pill ${aiError ? 'off' : (verified ? 'ok' : 'warn')}`;
      hb.textContent = aiError ? 'Revisar' : (verified ? 'Conectada' : (online ? 'Sin probar' : 'Sin sesión'));
      hd.textContent = aiError || (verified
        ? `ChatGPT conectado · Modelo: ${state.config?.model || 'default'}`
        : (online ? 'Sesión local detectada. Pulsa Probar conexión para confirmar.' : 'No se detectó sesión activa de Codex. Pulsa Conectar / Renovar sesión.'));
    }
  } catch (error) {
    console.error('No se pudo consultar estado de IA:', error);
  }
}

function updateBusinessWordCount() {
  const fields = ['Name', 'Category', 'Description', 'Address', 'Hours'];
  let text = '';
  fields.forEach(f => {
    const el = $(`#business${f}`);
    if (el) text += ' ' + (el.value || '');
  });
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const countEl = $('#aiContextWordCount');
  if (countEl) countEl.textContent = words;
}

function assignProfile(profile = {}) {
  const fields = ['name', 'category', 'description', 'phone', 'email', 'address', 'website', 'hours'];
  fields.forEach(field => {
    const input = $(`#business${field.charAt(0).toUpperCase()}${field.slice(1)}`);
    if (input) input.value = profile[field] || '';
  });
  $('#businessInitial').textContent = (profile.name || 'N').trim().charAt(0).toUpperCase() || 'N';
  updateBusinessWordCount();
}

async function loadBusinessProfile() {
  try {
    const data = await api('/api/business/profile');
    assignProfile(data.profile);
  } catch (error) {
    showToast(`No se pudo cargar el negocio: ${error.message}`, true);
  }
}

async function saveBusiness(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const body = Object.fromEntries(new FormData(form));
  $('#businessSaveState').textContent = 'Guardando…';
  try {
    const data = await api('/api/business/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assignProfile(data.profile);
    $('#businessSaveState').textContent = 'Guardado ✓';
    showToast('Información del negocio guardada y cargada en la memoria de la IA.');
  } catch (error) {
    $('#businessSaveState').textContent = 'No guardado';
    showToast(error.message, true);
  }
}

function populatePromotionImages() {
  const select = $('#promotionImage');
  const selected = select.value;
  select.innerHTML = '<option value="">Sin imagen</option>' + state.media
    .filter(asset => asset.mime_type.startsWith('image/'))
    .map(asset => `<option value="${escapeHtml(asset.url)}">${escapeHtml(asset.original_name)}</option>`).join('');
  if ([...select.options].some(option => option.value === selected)) select.value = selected;
}

function updateQuickPromoSelect() {
  const select = $('#quickPromoSelect');
  if (!select) return;
  const activePromos = state.promotions.filter(p => p.active);
  if (!activePromos.length) {
    select.innerHTML = '<option value="">No hay promociones activas</option>';
    return;
  }
  select.innerHTML = '<option value="">Selecciona una promoción…</option>' + activePromos.map(p => 
    `<option value="${p.id}">${escapeHtml(p.title)} ${p.code ? `(${p.code})` : ''}</option>`
  ).join('');
}

function renderPromotions() {
  const grid = $('#promotionGrid');
  updateQuickPromoSelect();
  if (!state.promotions.length) {
    grid.innerHTML = '<div class="empty-wide">Crea tu primera promoción para verla aquí.</div>';
    return;
  }
  grid.innerHTML = state.promotions.map(promotion => `
    <article class="promotion-card">
      <span class="promotion-status">${promotion.active ? 'ACTIVA' : 'PAUSADA'}</span>
      <div class="promotion-image ${promotion.image_url ? '' : 'no-image'}" ${promotion.image_url ? `style="background-image:url('${escapeHtml(promotion.image_url)}')"` : ''}></div>
      <div class="promotion-body">
        <h3>${escapeHtml(promotion.title)}</h3>
        <p>${escapeHtml(truncate(promotion.description || 'Sin descripción', 130))}</p>
        ${promotion.code ? `<span class="promotion-tag">${escapeHtml(promotion.code)}</span>` : ''}
        <button type="button" class="btn-share-chat" data-promo-id="${promotion.id}">💬 Compartir en chat actual</button>
      </div>
      <button class="promotion-delete" data-promotion-id="${promotion.id}">Eliminar</button>
    </article>
  `).join('');

  $$('.promotion-delete').forEach(button => button.addEventListener('click', () => removePromotion(button.dataset.promotionId)));
  $$('.btn-share-chat').forEach(button => button.addEventListener('click', () => sendPromotionToCurrentChat(button.dataset.promoId)));
}

function sendPromotionToCurrentChat(promoId) {
  const promo = state.promotions.find(p => String(p.id) === String(promoId));
  if (!promo) return;
  let text = `🏷️ *${promo.title}*\n${promo.description || ''}`;
  if (promo.code) text += `\n*Código:* ${promo.code}`;
  if (promo.cta) text += `\n${promo.cta}`;
  
  insertTextIntoComposer(text);
  setView('inbox');
  showToast('Promoción insertada en el cuadro de mensaje.');
}

async function loadPromotions() {
  try {
    const data = await api('/api/business/promotions');
    state.promotions = data.promotions || [];
    renderPromotions();
  } catch (error) {
    showToast(`No se pudieron cargar promociones: ${error.message}`, true);
  }
}

async function savePromotion(event) {
  event.preventDefault();
  const promotion = {
    title: $('#promotionTitle').value,
    description: $('#promotionDescription').value,
    code: $('#promotionCode').value,
    cta: $('#promotionCta').value,
    imageUrl: $('#promotionImage').value,
    active: $('#promotionActive').checked,
    startsAt: $('#promotionStart').value,
    endsAt: $('#promotionEnd').value
  };
  try {
    await api('/api/business/promotions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(promotion) });
    event.currentTarget.reset();
    $('#promotionActive').checked = true;
    $('#promotionFormCard').hidden = true;
    await loadPromotions();
    showToast('Promoción guardada y disponible para la IA.');
  } catch (error) {
    showToast(error.message, true);
  }
}

async function removePromotion(id) {
  if (!window.confirm('¿Eliminar esta promoción?')) return;
  try {
    await api(`/api/business/promotions/${id}`, { method: 'DELETE' });
    await loadPromotions();
    showToast('Promoción eliminada.');
  } catch (error) {
    showToast(error.message, true);
  }
}

function assetIcon(asset) {
  if (asset.mime_type.startsWith('image/')) return '';
  if (asset.mime_type === 'application/pdf') return 'PDF';
  if (asset.mime_type.includes('word')) return 'DOC';
  if (asset.mime_type.includes('sheet') || asset.mime_type.includes('excel')) return 'XLS';
  if (asset.mime_type.includes('presentation') || asset.mime_type.includes('powerpoint')) return 'PPT';
  return 'TXT';
}

function renderMedia() {
  $('#mediaCount').textContent = `${state.media.length} archivo${state.media.length === 1 ? '' : 's'}`;
  const grid = $('#mediaGrid');
  grid.replaceChildren();
  if (!state.media.length) {
    const empty = document.createElement('div'); empty.className = 'empty-wide'; empty.textContent = 'Tu biblioteca está vacía.'; grid.append(empty);
    populatePromotionImages(); return;
  }
  for (const asset of state.media) {
    const card = document.createElement('article'); card.className = 'asset-card';
    const link = document.createElement('a'); link.href = asset.url; link.target = '_blank'; link.rel = 'noopener'; link.title = `Abrir ${asset.original_name}`;
    const thumb = document.createElement('div'); thumb.className = 'asset-thumb'; thumb.textContent = assetIcon(asset);
    if (asset.mime_type.startsWith('image/')) {
      const image = document.createElement('img');
      image.src = asset.url;
      image.alt = `Vista previa de ${asset.original_name}`;
      image.loading = 'lazy';
      image.decoding = 'async';
      thumb.append(image);
    }
    link.append(thumb);
    const meta = document.createElement('div'); meta.className = 'asset-meta';
    const name = document.createElement('strong'); name.title = asset.original_name; name.textContent = asset.original_name;
    const size = document.createElement('span'); size.textContent = fileSize(asset.byte_size);
    const share = document.createElement('button'); share.type = 'button'; share.className = 'btn-share-chat'; share.textContent = '📎 Compartir en chat';
    share.addEventListener('click', () => { setPendingAttachment(asset); setView('inbox'); showToast('Archivo adjunto. Selecciona un contacto y pulsa enviar.'); });
    const status = document.createElement('span');
    const analysisStatus = asset.analysis_status || 'not_analyzed';
    status.className = `asset-analysis ${analysisStatus}`;
    status.textContent = analysisStatus === 'ready' ? (asset.analysis_enabled ? 'Texto disponible para la IA' : 'Texto guardado · inactivo')
      : analysisStatus === 'processing' ? 'Analizando archivo…' : analysisStatus === 'pending' ? 'En espera de análisis…'
      : analysisStatus === 'error' ? 'No se pudo completar el análisis' : 'Sin analizar';
    if (asset.analysis_note) status.title = asset.analysis_note;
    const actions = document.createElement('div'); actions.className = 'asset-analysis-actions';
    const busy = ['pending', 'processing'].includes(analysisStatus);
    const view = document.createElement('button'); view.type = 'button'; view.disabled = busy;
    view.textContent = analysisStatus === 'ready' ? 'Revisar texto' : 'Ver o agregar texto';
    view.addEventListener('click', () => openAnalysis(asset.id)); actions.append(view);
    if (asset.mime_type === 'application/pdf' || asset.mime_type.startsWith('image/')) {
      const analyze = document.createElement('button'); analyze.type = 'button'; analyze.disabled = busy;
      analyze.textContent = busy ? 'Analizando…' : analysisStatus === 'not_analyzed' ? 'Analizar' : 'Volver a analizar';
      analyze.addEventListener('click', () => analyzeMedia(asset)); actions.append(analyze);
    }
    meta.append(name, size, status, actions, share);
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'asset-remove'; remove.title = 'Eliminar archivo'; remove.setAttribute('aria-label', `Eliminar ${asset.original_name}`); remove.textContent = '×';
    remove.addEventListener('click', () => removeMedia(asset.id));
    card.append(link, meta, remove); grid.append(card);
  }
  populatePromotionImages();
}

async function loadMedia() {
  try {
    const data = await api('/api/business/media');
    state.media = data.media || [];
    renderMedia();
    if (state.activeView === 'media' && state.media.some(asset => ['pending', 'processing'].includes(asset.analysis_status)) && !state.mediaPoll) {
      state.mediaPoll = window.setTimeout(() => { state.mediaPoll = null; if (state.activeView === 'media') loadMedia(); }, 2500);
    }
  } catch (error) { showToast(`No se pudo cargar la biblioteca: ${error.message}`, true); }
}

async function analyzeMedia(asset) {
  if (asset.analysis_status === 'ready' && !window.confirm('Volver a analizar reemplazará el texto guardado de este archivo. ¿Continuar?')) return;
  try {
    await api(`/api/business/media/${asset.id}/analyze`, { method: 'POST' });
    await loadMedia(); showToast('Análisis iniciado.');
  } catch (error) { showToast(`No se pudo iniciar el análisis: ${error.message}`, true); }
}

async function openAnalysis(id) {
  try {
    const { analysis } = await api(`/api/business/media/${id}/analysis`);
    const dialog = $('#analysisDialog'); dialog.dataset.assetId = id;
    $('#analysisTitle').textContent = analysis.asset.original_name;
    $('#analysisNote').textContent = analysis.note || 'Revisa o agrega información para que el asistente la utilice.';
    $('#analysisText').value = analysis.text || '';
    $('#analysisEnabled').checked = analysis.enabled || (analysis.status === 'not_analyzed' && !analysis.text);
    dialog.showModal();
  } catch (error) { showToast(`No se pudo abrir el análisis: ${error.message}`, true); }
}

async function saveAnalysis(event) {
  event.preventDefault();
  const dialog = $('#analysisDialog');
  try {
    await api(`/api/business/media/${encodeURIComponent(dialog.dataset.assetId)}/analysis`, { method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: $('#analysisText').value, enabled: $('#analysisEnabled').checked }) });
    dialog.close(); await loadMedia(); showToast('Texto guardado.');
  } catch (error) { showToast(`No se pudo guardar el texto: ${error.message}`, true); }
}

async function uploadFile(file) {
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) return showToast('El archivo supera el máximo de 10 MB.', true);
  const formData = new FormData();
  formData.append('file', file);
  try {
    showToast(`Subiendo ${file.name}…`);
    const result = await api('/api/business/media', { method: 'POST', body: formData });
    $('#fileInput').value = '';
    await loadMedia();
    showToast(result.analysisWarning || (['pending', 'processing'].includes(result.asset?.analysis_status) ? 'Archivo guardado; análisis iniciado.' : 'Archivo guardado en la biblioteca.'));
  } catch (error) {
    showToast(`No se pudo subir el archivo: ${error.message}`, true);
  }
}

async function removeMedia(id) {
  if (!window.confirm('¿Eliminar este archivo de la biblioteca local?')) return;
  try {
    await api(`/api/business/media/${id}`, { method: 'DELETE' });
    await loadMedia();
    showToast('Archivo eliminado.');
  } catch (error) {
    showToast(error.message, true);
  }
}

function renderKnowledge() {
  const list = $('#knowledgeList');
  list.replaceChildren();
  if (!state.knowledge.length) {
    const empty = document.createElement('p'); empty.className = 'admin-empty';
    empty.textContent = 'Aún no hay servicios o información adicional.'; list.append(empty); return;
  }
  for (const entry of state.knowledge) {
    const card = document.createElement('article'); card.className = 'knowledge-card';
    const title = document.createElement('h4'); title.textContent = entry.title;
    const content = document.createElement('p'); content.className = 'knowledge-content'; content.id = `knowledge-text-${entry.id}`; content.textContent = entry.content;
    const expand = document.createElement('button'); expand.type = 'button'; expand.className = 'knowledge-expand'; expand.hidden = true;
    expand.textContent = 'Ver más'; expand.setAttribute('aria-expanded', 'false'); expand.setAttribute('aria-controls', content.id);
    expand.addEventListener('click', () => {
      const expanded = expand.getAttribute('aria-expanded') !== 'true';
      expand.setAttribute('aria-expanded', String(expanded));
      expand.textContent = expanded ? 'Ver menos' : 'Ver más';
      content.classList.toggle('is-expanded', expanded);
      if (expanded) content.tabIndex = 0; else { content.removeAttribute('tabindex'); content.scrollTop = 0; }
    });
    const footer = document.createElement('div'); footer.className = 'knowledge-card-footer';
    const status = document.createElement('span'); status.className = `knowledge-state${entry.active ? '' : ' inactive'}`;
    status.textContent = entry.active ? 'Disponible para la IA' : 'Inactivo';
    const actions = document.createElement('div'); actions.className = 'knowledge-card-actions';
    const edit = document.createElement('button'); edit.type = 'button'; edit.textContent = 'Editar';
    edit.addEventListener('click', () => openKnowledgeForm(entry));
    const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Eliminar';
    remove.addEventListener('click', () => deleteKnowledge(entry));
    actions.append(edit, remove); footer.append(status, actions); card.append(title, content, expand, footer); list.append(card);
  }
  requestAnimationFrame(updateKnowledgeOverflow);
}

function updateKnowledgeOverflow() {
  $$('#knowledgeList .knowledge-card').forEach(card => {
    const content = card.querySelector('.knowledge-content');
    const button = card.querySelector('.knowledge-expand');
    if (button.getAttribute('aria-expanded') === 'true' || !content.clientHeight) return;
    button.hidden = content.scrollHeight <= content.clientHeight + 1;
  });
}

async function loadKnowledge() {
  try { const data = await api('/api/business/knowledge'); state.knowledge = data.entries || []; renderKnowledge(); }
  catch (error) { showToast(`No se pudo cargar la información: ${error.message}`, true); }
}

function openKnowledgeForm(entry = null) {
  $('#knowledgeId').value = entry?.id || '';
  $('#knowledgeTitle').value = entry?.title || '';
  $('#knowledgeContent').value = entry?.content || '';
  $('#knowledgeActive').checked = entry ? entry.active : true;
  $('#knowledgeForm').hidden = false;
  $('#knowledgeTitle').focus();
}

async function saveKnowledge(event) {
  event.preventDefault();
  const id = $('#knowledgeId').value;
  const payload = { title: $('#knowledgeTitle').value, content: $('#knowledgeContent').value, active: $('#knowledgeActive').checked };
  if (id) payload.id = Number(id);
  try {
    await api('/api/business/knowledge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    $('#knowledgeForm').hidden = true;
    await loadKnowledge();
    showToast('Información guardada.');
  } catch (error) { showToast(`No se pudo guardar: ${error.message}`, true); }
}

async function deleteKnowledge(entry) {
  if (!window.confirm(`¿Eliminar «${entry.title}» de la información del negocio?`)) return;
  try {
    await api(`/api/business/knowledge/${entry.id}`, { method: 'DELETE' });
    await loadKnowledge(); showToast('Información eliminada.');
  } catch (error) { showToast(`No se pudo eliminar: ${error.message}`, true); }
}

function updateProviderUI(provider) {
  const isApiKey = provider === 'openai-api';
  const apiKeySection = $('#apiKeySection');
  const oauthSectionCard = $('#oauthSectionCard');

  if (apiKeySection) apiKeySection.style.display = isApiKey ? 'block' : 'none';
  if (oauthSectionCard) oauthSectionCard.style.display = isApiKey ? 'none' : 'block';

  const hint = $('#apiKeyStatusHint');
  if (hint) {
    if (state.config?.hasApiKey) {
      hint.textContent = '✓ Ya tienes una API Key guardada de OpenAI. Deja el campo vacío para conservarla o escribe una nueva.';
      hint.style.color = '#1f7a4e';
    } else {
      hint.textContent = 'No requiere suscripción Plus. Usa saldo prepagado de platform.openai.com.';
      hint.style.color = '#6d8279';
    }
  }
}

function applyConfig(config) {
  state.config = config;
  $('#aiEnabledToggle').checked = Boolean(config.aiEnabled);
  $('#systemPrompt').value = config.systemPrompt || '';
  $('#autoReplyPrefix').value = config.autoReplyPrefix || '';

  const provider = config.provider || 'oauth-proxy';
  const radio = $(`input[name="aiProviderRadio"][value="${provider}"]`);
  if (radio) radio.checked = true;
  if ($('#autoRejectCallsToggle')) $('#autoRejectCallsToggle').checked = Boolean(config.autoRejectCalls);
  if ($('#autoReplyOnCallToggle')) $('#autoReplyOnCallToggle').checked = config.autoReplyOnCall !== false;
  if ($('#callReplyMessage')) $('#callReplyMessage').value = config.callReplyMessage || '';
  updateProviderUI(provider);
}

async function loadModels(selectedModel) {
  const select = $('#modelSelect');
  const provider = state.config?.provider || $('input[name="aiProviderRadio"]:checked')?.value || 'oauth-proxy';
  const modelStatus = $('#modelStatus');
  modelStatus.textContent = '';

  if (provider === 'openai-api') {
    const officialModels = [
      { key: 'gpt-4o-mini', name: 'GPT-4o Mini (Recomendado - Ultra rápido y económico)' },
      { key: 'gpt-4o', name: 'GPT-4o (Máxima inteligencia)' },
      { key: 'gpt-3.5-turbo', name: 'GPT-3.5 Turbo' }
    ];
    select.innerHTML = officialModels.map(m => `<option value="${m.key}">${m.name}</option>`).join('');
    select.value = selectedModel || state.config?.model || 'gpt-4o-mini';
    if (!select.value) select.value = 'gpt-4o-mini';
    return;
  }

  try {
    const data = await api('/api/openclaw/models');
    const models = data.models || [];
    select.innerHTML = models.length
      ? models.map(model => `<option value="${escapeHtml(model.key)}">${escapeHtml(model.name || model.key)}</option>`).join('')
      : '<option value="">No hay modelos disponibles</option>';
    select.value = selectedModel || state.config?.model || data.defaultModel || '';
    if (models.length && !select.value) select.value = data.defaultModel || models[0].key;
    if (!models.length) modelStatus.textContent = 'El servicio no devolvió modelos. Revisa la conexión de IA.';
  } catch (error) {
    const fallback = selectedModel || state.config?.model || (provider === 'oauth-proxy' ? 'gpt-6-luna' : '');
    select.innerHTML = fallback
      ? `<option value="${escapeHtml(fallback)}">${escapeHtml(fallback)} (sin verificar)</option>`
      : '<option value="">No se pudieron cargar modelos</option>';
    modelStatus.textContent = `No se pudo consultar la lista de modelos. ${error.message}`;
    fetchOAuthStatus();
  }
}

async function loadSettings() {
  try {
    const config = await api('/api/config');
    applyConfig(config);
    await loadModels(config.model);
  } catch (error) {
    showToast(`No se pudo cargar la configuración: ${error.message}`, true);
  }
}

async function saveConfig(event) {
  event.preventDefault();
  const selectedProvider = $('input[name="aiProviderRadio"]:checked')?.value || 'oauth-proxy';
  const apiKeyVal = $('#apiKeyInput')?.value.trim();

  const payload = {
    aiEnabled: $('#aiEnabledToggle').checked,
    provider: selectedProvider,
    model: $('#modelSelect').value,
    systemPrompt: $('#systemPrompt').value,
    autoReplyPrefix: $('#autoReplyPrefix').value,
    autoRejectCalls: Boolean($('#autoRejectCallsToggle')?.checked),
    autoReplyOnCall: Boolean($('#autoReplyOnCallToggle')?.checked),
    callReplyMessage: $('#callReplyMessage')?.value || ''
  };

  if (selectedProvider === 'openai-api' && apiKeyVal) {
    payload.apiKey = apiKeyVal;
  }

  try {
    const data = await api('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    applyConfig(data.config);
    if ($('#apiKeyInput')) $('#apiKeyInput').value = '';
    showToast('Configuración del asistente guardada.');
    fetchOAuthStatus();
  } catch (error) {
    showToast(error.message, true);
  }
}

async function testAi() {
  const button = $('#testAiButton');
  button.disabled = true;
  button.textContent = 'Probando…';
  try {
    const result = await api('/api/ai/test', { method: 'POST' });
    if (!result.success) throw new Error(result.error || 'La IA no respondió');
    $('#aiTestResult').textContent = `✓ ${result.reply || 'Respuesta recibida'}`;
    showToast('La IA respondió correctamente.');
  } catch (error) {
    $('#aiTestResult').textContent = `Error: ${error.message}`;
    showToast(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = '🧪 Probar respuesta';
    fetchOAuthStatus();
  }
}

async function startCodexLogin() {
  try {
    const result = await api('/api/openclaw/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    showToast(result.message || 'Se abrió la consola para iniciar sesión.');
  } catch (error) {
    showToast(error.message, true);
  }
}

function insertTextIntoComposer(text) {
  const composer = $('#composerMessage');
  if (!composer) return;
  if (composer.value.trim()) {
    composer.value += `\n${text}`;
  } else {
    composer.value = text;
  }
  composer.focus();
  autoGrowComposer();
}

function setPendingAttachment(asset) {
  state.pendingAttachment = asset || null;
  $('#attachmentPreview').hidden = !asset;
  $('#attachmentName').textContent = asset ? `📎 ${asset.original_name}` : '';
}

function openMediaPickerModal() {
  const modal = $('#mediaPickerModal');
  const list = $('#pickerAssetList');
  if (!modal || !list) return;

  if (!state.media.length) {
    list.innerHTML = '<p class="empty-wide">Tu biblioteca está vacía. Ve a la pestaña Biblioteca para subir catálogos o imágenes.</p>';
  } else {
    list.innerHTML = state.media.map(asset => `
      <div class="picker-asset-item">
        <div class="picker-asset-info">
          <strong>${escapeHtml(asset.original_name)}</strong>
          <span>${escapeHtml(fileSize(asset.byte_size))}</span>
        </div>
        <button type="button" class="primary-button btn-sm" data-asset-id="${asset.id}">Adjuntar</button>
      </div>
    `).join('');

    $$('#pickerAssetList button').forEach(btn => {
      btn.addEventListener('click', () => {
        setPendingAttachment(state.media.find(asset => String(asset.id) === btn.dataset.assetId));
        modal.hidden = true;
        showToast('Archivo adjunto. Pulsa enviar para compartirlo.');
      });
    });
  }

  modal.hidden = false;
}

// El asistente administrativo solo busca y prepara borradores; el envío tiene una revisión aparte.
function renderAdminChat() {
  const thread = $('#adminThread');
  thread.replaceChildren();
  const messages = state.admin.messages.length ? state.admin.messages : [{ role: 'assistant', content: 'Hola, soy tu asistente de WhatsNova. Puedo buscar en los mensajes guardados, mostrarte las coincidencias y ayudarte a preparar una respuesta. ¿Por dónde empezamos?' }];
  for (const message of messages) {
    const bubble = document.createElement('div');
    bubble.className = `admin-bubble ${message.role === 'user' ? 'user' : 'assistant'}`;
    const label = document.createElement('small');
    label.textContent = message.role === 'user' ? 'Tú' : 'WhatsNova';
    const text = document.createElement('div');
    text.textContent = message.content;
    bubble.append(label, text);
    thread.append(bubble);
  }
  thread.scrollTop = thread.scrollHeight;
}

function updateAdminControls() {
  const running = state.admin.job?.status === 'running';
  const selected = state.admin.selected.size;
  $('#adminSelectedCount').textContent = `${selected} seleccionado${selected === 1 ? '' : 's'}`;
  $('#adminReviewButton').disabled = running || !state.admin.search || !selected || !$('#adminDraft').value.trim();
  $('#adminInput').disabled = running;
  $('#adminAskButton').disabled = running;
  $$('#adminTargetList input').forEach(input => { input.disabled = running || input.dataset.sent === 'true'; });
}

function renderAdminSearch() {
  const list = $('#adminTargetList');
  const search = state.admin.search;
  list.replaceChildren();
  if (!search) {
    $('#adminSearchSummary').textContent = 'Haz una búsqueda para ver coincidencias.';
    const empty = document.createElement('p'); empty.className = 'admin-empty';
    empty.textContent = 'Aquí aparecerán los contactos y el mensaje que coincidió.'; list.append(empty);
    updateAdminControls(); return;
  }
  const count = search.targets.length;
  $('#adminSearchSummary').textContent = `${count} coincidencia${count === 1 ? '' : 's'} para ${search.description}. Revisa cada fragmento.`;
  if (!count) {
    const empty = document.createElement('p'); empty.className = 'admin-empty';
    empty.textContent = 'No se encontraron coincidencias en los mensajes guardados.'; list.append(empty);
  }
  for (const target of search.targets) {
    const label = document.createElement('label'); label.className = `admin-target${target.sent_at ? ' is-sent' : ''}`;
    const input = document.createElement('input'); input.type = 'checkbox'; input.value = target.contact;
    input.checked = state.admin.selected.has(target.contact); input.dataset.sent = target.sent_at ? 'true' : 'false';
    input.disabled = Boolean(target.sent_at) || state.admin.job?.status === 'running';
    const content = document.createElement('span');
    const name = document.createElement('strong'); name.textContent = target.name ? `${target.name} · ${displayContact(target.contact)}` : displayContact(target.contact);
    const excerpt = document.createElement('small'); excerpt.textContent = `“${target.excerpt}”`;
    content.append(name, excerpt);
    if (target.sent_at) { const status = document.createElement('em'); status.textContent = 'Ya contactado en esta búsqueda'; content.append(status); }
    label.append(input, content); list.append(label);
    input.addEventListener('change', () => {
      if (input.checked && state.admin.selected.size >= 20) { input.checked = false; showToast('Puedes seleccionar hasta 20 personas por envío.', true); return; }
      if (input.checked) state.admin.selected.add(target.contact); else state.admin.selected.delete(target.contact);
      updateAdminControls();
    });
  }
  updateAdminControls();
}

function renderAdminJob() {
  const job = state.admin.job;
  if (!job) { $('#adminJobStatus').textContent = ''; updateAdminControls(); return; }
  const sent = job.targets.filter(item => item.status === 'sent').length;
  const uncertain = job.targets.filter(item => item.status === 'uncertain');
  const pending = job.targets.filter(item => item.status === 'pending' || item.status === 'sending').length;
  const names = uncertain.map(item => {
    const target = state.admin.search?.targets.find(entry => entry.contact === item.contact);
    return target?.name ? `${target.name} (${displayContact(item.contact)})` : displayContact(item.contact);
  });
  const note = uncertain.length ? ` Sin confirmar: ${names.join(', ')}. Revisa esas conversaciones antes de reintentar.` : '';
  $('#adminJobStatus').textContent = job.status === 'running'
    ? `Enviando: ${sent} confirmado(s), ${pending} pendiente(s).${note}`
    : `Envío ${job.status === 'interrupted' ? 'interrumpido' : 'finalizado'}: ${sent} confirmado(s), ${uncertain.length} sin confirmar y ${pending} pendiente(s).${note}`;
  updateAdminControls();
}

function applyAdminSession(data) {
  const oldId = state.admin.search?.id;
  state.admin.messages = data.messages || [];
  state.admin.search = data.search || null;
  state.admin.job = data.job?.search_id === state.admin.search?.id ? data.job : null;
  if (oldId !== state.admin.search?.id) {
    state.admin.selected = new Set((state.admin.search?.targets || []).filter(target => !target.sent_at).slice(0, 20).map(target => target.contact));
  } else {
    const eligible = new Set((state.admin.search?.targets || []).filter(target => !target.sent_at).map(target => target.contact));
    state.admin.selected = new Set([...state.admin.selected].filter(contact => eligible.has(contact)));
  }
  if (typeof data.draft === 'string') $('#adminDraft').value = data.draft;
  renderAdminChat(); renderAdminSearch(); renderAdminJob();
  if (state.admin.job?.status === 'running') scheduleAdminPoll();
}

async function loadAdminSession() {
  try { applyAdminSession(await api('/api/admin/session')); }
  catch (error) { showToast(`No se pudo abrir el asistente: ${error.message}`, true); }
}

async function submitAdminChat(event) {
  event?.preventDefault();
  const input = $('#adminInput');
  const message = input.value.trim();
  if (!message) return;
  $('#adminAskButton').disabled = true;
  input.disabled = true;
  try {
    const data = await api('/api/admin/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }) });
    input.value = '';
    applyAdminSession(data);
  } catch (error) { showToast(`No se pudo procesar la consulta: ${error.message}`, true); }
  finally { updateAdminControls(); }
}

function reviewAdminSend() {
  const search = state.admin.search;
  const message = $('#adminDraft').value.trim();
  const contacts = [...state.admin.selected];
  if (!search || !message || !contacts.length || contacts.length > 20) return;
  const targets = search.targets.filter(target => contacts.includes(target.contact) && !target.sent_at);
  if (targets.length !== contacts.length) return showToast('La selección cambió. Vuelve a revisar los contactos.', true);
  state.admin.review = { searchId: search.id, contacts, message, requestId: crypto.randomUUID() };
  $('#adminReviewCount').textContent = `Vas a escribir a ${contacts.length} persona${contacts.length === 1 ? '' : 's'}.`;
  const list = $('#adminReviewRecipients'); list.replaceChildren();
  for (const target of targets) {
    const item = document.createElement('li');
    item.textContent = target.name ? `${target.name} · ${displayContact(target.contact)}` : displayContact(target.contact);
    list.append(item);
  }
  $('#adminReviewMessage').textContent = message;
  $('#adminReviewDialog').showModal();
}

async function confirmAdminSend() {
  const review = state.admin.review;
  if (!review) return;
  const button = $('#adminConfirmSend'); button.disabled = true;
  try {
    const data = await api('/api/admin/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...review, confirmed: true }) });
    state.admin.job = data.job;
    $('#adminReviewDialog').close();
    renderAdminSearch(); renderAdminJob(); scheduleAdminPoll();
  } catch (error) { showToast(`No se pudo iniciar el envío: ${error.message}`, true); }
  finally { button.disabled = false; }
}

function scheduleAdminPoll() {
  if (state.admin.polling || !state.admin.job?.id) return;
  state.admin.polling = window.setTimeout(async () => {
    state.admin.polling = null;
    try {
      const data = await api(`/api/admin/jobs/${encodeURIComponent(state.admin.job.id)}`);
      state.admin.job = data.job;
      renderAdminJob();
      if (data.job.status === 'running') scheduleAdminPoll(); else await loadAdminSession();
    } catch (error) { $('#adminJobStatus').textContent = `No se pudo actualizar el envío: ${error.message}. Abre de nuevo el asistente para revisar su estado.`; }
  }, 1500);
}

function wireEvents() {
  window.addEventListener('resize', updateKnowledgeOverflow);
  $('#analysisForm').addEventListener('submit', saveAnalysis);
  $('#analysisCancel').addEventListener('click', () => $('#analysisDialog').close());
  $('#newKnowledgeButton').addEventListener('click', () => openKnowledgeForm());
  $('#knowledgeCancel').addEventListener('click', () => { $('#knowledgeForm').hidden = true; });
  $('#knowledgeForm').addEventListener('submit', saveKnowledge);
  $('#adminChatForm').addEventListener('submit', submitAdminChat);
  $('#adminInput').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); $('#adminChatForm').requestSubmit(); }
  });
  $$('.admin-suggestions button').forEach(button => button.addEventListener('click', () => {
    $('#adminInput').value = button.dataset.adminExample; $('#adminInput').focus();
  }));
  $('#adminDraft').addEventListener('input', updateAdminControls);
  $('#adminReviewButton').addEventListener('click', reviewAdminSend);
  $('#adminCancelSend').addEventListener('click', () => $('#adminReviewDialog').close());
  $('#adminConfirmSend').addEventListener('click', confirmAdminSend);
  $$('.nav-item').forEach(button => button.addEventListener('click', () => setView(button.dataset.viewTarget)));
  
  // Refrescar
  $('#refreshButton').addEventListener('click', async () => { 
    await Promise.all([fetchStatus(), fetchOAuthStatus(), loadConversations()]); 
    showToast('Datos actualizados.'); 
  });

  // Alternar sonido
  $('#soundToggle').addEventListener('click', () => {
    state.soundEnabled = !state.soundEnabled;
    $('#soundToggle').textContent = state.soundEnabled ? '🔔' : '🔕';
    $('#soundToggle').title = `Sonido de notificaciones: ${state.soundEnabled ? 'Activado' : 'Silenciado'}`;
    showToast(`Sonido ${state.soundEnabled ? 'activado' : 'silenciado'}.`);
  });

  // Filtros de conversación
  $$('.conversation-filter-bar .filter-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      $$('.conversation-filter-bar .filter-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      state.conversationFilter = chip.dataset.filter;
      renderConversations();
    });
  });

  // Búsqueda y conversación nueva
  $('#conversationSearch').addEventListener('input', renderConversations);
  $('#newConversationButton').addEventListener('click', startNewConversation);
  $('#btnReconnectWhatsApp').addEventListener('click', async () => {
    try {
      const result = await api('/api/whatsapp/reconnect', { method: 'POST' });
      showToast(result.message);
      await fetchStatus();
    } catch (error) { showToast(`No se pudo reintentar: ${error.message}`, true); }
  });

  $('#editContactNameButton').addEventListener('click', () => {
    if (!state.selectedContact) return;
    const dialog = $('#contactNameDialog');
    dialog.dataset.contact = state.selectedContact;
    $('#contactNameInput').value = state.selectedConversation?.name || '';
    dialog.showModal();
    $('#contactNameInput').focus();
  });

  $('#toggleContactAiButton').addEventListener('click', async () => {
    if (!state.selectedContact) return;
    const nextPaused = !Boolean(state.selectedConversation?.ai_paused);
    try {
      await api(`/api/crm/conversations/${encodeURIComponent(state.selectedContact)}/ai-paused`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paused: nextPaused })
      });
      await loadConversations();
      showToast(nextPaused ? 'IA pausada para este contacto.' : 'IA reanudada para este contacto.');
    } catch (error) {
      showToast(`No se pudo cambiar el estado de IA: ${error.message}`, true);
    }
  });

  $('#contactStatusSelect').addEventListener('change', async (event) => {
    if (!state.selectedContact) return;
    try {
      await api(`/api/crm/conversations/${encodeURIComponent(state.selectedContact)}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: event.target.value })
      });
      await loadConversations();
      showToast('Estado del contacto actualizado.');
    } catch (error) {
      showToast(`No se pudo actualizar el estado: ${error.message}`, true);
    }
  });
  $('#cancelContactName').addEventListener('click', () => $('#contactNameDialog').close());
  $('#contactNameForm').addEventListener('submit', async event => {
    event.preventDefault();
    const dialog = $('#contactNameDialog');
    const contact = dialog.dataset.contact;
    try {
      await api(`/api/crm/conversations/${encodeURIComponent(contact)}/name`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: $('#contactNameInput').value })
      });
      dialog.close();
      await loadConversations();
      showToast('Nombre del contacto guardado.');
    } catch (error) {
      showToast(`No se pudo guardar el nombre: ${error.message}`, true);
    }
  });

  // Visor modal de imágenes y stickers
  $('#messageThread').addEventListener('click', (event) => {
    const btn = event.target.closest('.media-zoom-btn');
    if (btn && btn.dataset.zoomSrc) {
      openImageViewer(btn.dataset.zoomSrc, btn.dataset.zoomName || 'Imagen recibida');
    }
  });
  $('#imageViewerClose').addEventListener('click', () => $('#imageViewerDialog').close());
  $('#imageViewerDialog').addEventListener('click', (event) => {
    if (event.target === $('#imageViewerDialog')) $('#imageViewerDialog').close();
  });

  // Composer
  $('#composerForm').addEventListener('submit', sendComposerMessage);
  $('#composerMessage').addEventListener('input', autoGrowComposer);
  $('#composerMessage').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      $('#composerForm').dispatchEvent(new Event('submit', { cancelable: true }));
    }
  });

  $('#copyContactButton').addEventListener('click', async () => {
    try { 
      await navigator.clipboard.writeText(state.selectedContact); 
      showToast('Contacto copiado.'); 
    } catch (_) { 
      showToast('No se pudo copiar el contacto.', true); 
    }
  });

  $('#toggleInspectorButton').addEventListener('click', () => {
    const layout = $('.inbox-layout');
    if (!layout) return;
    const open = layout.classList.toggle('inspector-open');
    $('#toggleInspectorButton').classList.toggle('active', open);
  });

  // Chips de respuesta rápida
  $$('.quick-chip').forEach(chip => {
    chip.addEventListener('click', () => insertTextIntoComposer(chip.dataset.insert));
  });

  // Quick actions del inspector
  $$('.quick-action').forEach(button => button.addEventListener('click', () => {
    insertTextIntoComposer(button.dataset.quickMessage);
  }));

  // Enviar promoción desde inspector
  $('#btnSendPromoToChat').addEventListener('click', () => {
    const promoId = $('#quickPromoSelect').value;
    if (promoId) sendPromotionToCurrentChat(promoId);
  });

  // Adjuntar desde biblioteca
  $('#attachMediaButton').addEventListener('click', openMediaPickerModal);
  $('#removeAttachment').addEventListener('click', () => setPendingAttachment(null));
  $('#btnCloseMediaPicker').addEventListener('click', () => { $('#mediaPickerModal').hidden = true; });

  // Modal QR
  $('#btnOpenQrModal').addEventListener('click', openQrModal);
  $('#btnViewQrFromCard').addEventListener('click', openQrModal);
  $('#connectionBadge').addEventListener('click', () => {
    if ($('#connectionBadge').classList.contains('status-disconnected') || $('#connectionText').textContent.includes('QR')) {
      openQrModal();
    }
  });
  $('#btnCloseQrModal').addEventListener('click', closeQrModal);
  $('#btnDoneQrModal').addEventListener('click', closeQrModal);
  $('#btnRefreshQrModal').addEventListener('click', async () => {
    showToast('Actualizando QR…');
    await fetchStatus();
  });

  // Plantillas de negocio (1-click)
  $$('.template-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const template = businessTemplates[chip.dataset.template];
      if (template) {
        assignProfile(template);
        $('#businessSaveState').textContent = 'Plantilla cargada (sin guardar)';
        showToast(`Plantilla "${chip.textContent}" cargada en el formulario.`);
      }
    });
  });

  // Actualizar contador de palabras al escribir en ficha de negocio
  ['Name', 'Category', 'Description', 'Address', 'Hours'].forEach(f => {
    const el = $(`#business${f}`);
    if (el) el.addEventListener('input', updateBusinessWordCount);
  });

  $('#businessForm').addEventListener('submit', saveBusiness);

  // Promociones
  $('#openPromotionForm').addEventListener('click', async () => { 
    await loadMedia(); 
    $('#promotionFormCard').hidden = false; 
    $('#promotionTitle').focus(); 
  });
  $('#cancelPromotion').addEventListener('click', () => { 
    $('#promotionForm').reset(); 
    $('#promotionActive').checked = true; 
    $('#promotionFormCard').hidden = true; 
  });
  $('#promotionForm').addEventListener('submit', savePromotion);

  // Subir archivo
  $('#chooseFileButton').addEventListener('click', () => $('#fileInput').click());
  $('#fileInput').addEventListener('change', (event) => uploadFile(event.target.files[0]));
  const uploadCard = $('.upload-card');
  ['dragenter', 'dragover'].forEach(eventName => uploadCard.addEventListener(eventName, event => { event.preventDefault(); uploadCard.classList.add('dragging'); }));
  ['dragleave', 'drop'].forEach(eventName => uploadCard.addEventListener(eventName, event => { event.preventDefault(); uploadCard.classList.remove('dragging'); }));
  uploadCard.addEventListener('drop', event => uploadFile(event.dataTransfer.files[0]));

  // Selector de proveedor IA
  $$('input[name="aiProviderRadio"]').forEach(radio => {
    radio.addEventListener('change', () => {
      updateProviderUI(radio.value);
      loadModels();
    });
  });

  // Eye toggle de API Key
  $('#btnToggleApiKeyEye').addEventListener('click', () => {
    const input = $('#apiKeyInput');
    if (input.type === 'password') {
      input.type = 'text';
      $('#btnToggleApiKeyEye').textContent = '🔒';
    } else {
      input.type = 'password';
      $('#btnToggleApiKeyEye').textContent = '👁️';
    }
  });

  // Eventos de Inicio (conexiones principales) y cambio de modo operativo
  $('#homeCheckAllButton').addEventListener('click', async () => {
    await Promise.all([fetchStatus(), fetchOAuthStatus()]);
    showToast('Conexiones verificadas.');
  });
  $('#homeWaQrButton').addEventListener('click', openQrModal);
  $('#homeWaReconnectButton').addEventListener('click', async () => {
    try {
      const result = await api('/api/whatsapp/reconnect', { method: 'POST' });
      showToast(result.message);
      await fetchStatus();
    } catch (error) { showToast(error.message, true); }
  });
  $('#homeAiTestButton').addEventListener('click', async () => {
    await testAi();
    await fetchOAuthStatus();
  });
  $('#homeAiLoginButton').addEventListener('click', startCodexLogin);
  $('#homeAiConfigButton').addEventListener('click', () => setView('settings'));
  $$('.mode-btn, .mode-card').forEach(btn => btn.addEventListener('click', () => setOperationMode(btn.dataset.mode)));

  // Autenticación y cierre de sesión
  $('#authForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const errEl = $('#authError');
    errEl.hidden = true;
    const payload = {
      username: $('#authUsername').value.trim(),
      password: $('#authPassword').value
    };
    if (!state.authInitialized) payload.displayName = $('#authDisplayName').value.trim();
    const endpoint = state.authInitialized ? '/api/auth/login' : '/api/auth/setup';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo iniciar sesión.');
      state.user = data.user;
      $('#authPassword').value = '';
      $('#authOverlay').hidden = true;
      await bootstrapDashboard();
      showToast(`Bienvenido, ${state.user.displayName || state.user.username}.`);
    } catch (error) {
      errEl.textContent = error.message;
      errEl.hidden = false;
    }
  });
  $('#logoutButton').addEventListener('click', async () => {
    try { await fetch('/api/auth/logout', { method: 'POST' }); } catch (_) {}
    state.user = null;
    showAuthOverlay(true);
  });

  // Gestión de usuarios y roles
  $('#createUserForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await api('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: $('#newUserUsername').value.trim(),
          displayName: $('#newUserDisplayName').value.trim(),
          password: $('#newUserPassword').value,
          role: $('#newUserRole').value
        })
      });
      event.currentTarget.reset();
      showToast('Usuario creado correctamente.');
      await loadUsersAndAudit();
    } catch (error) {
      showToast(error.message, true);
    }
  });

  $('#configForm').addEventListener('submit', saveConfig);
  $('#refreshModelsButton').addEventListener('click', () => loadModels($('#modelSelect').value));
  $('#testAiButton').addEventListener('click', testAi);
  $('#btnOpenAiLogin').addEventListener('click', startCodexLogin);
}

let pollingStarted = false;

async function bootstrapDashboard() {
  applyRolePermissions();
  await Promise.all([
    fetchStatus(),
    fetchOAuthStatus(),
    loadConversations(),
    loadMedia(),
    loadBusinessProfile(),
    isAdmin() ? loadSettings() : api('/api/config').then(cfg => { state.config = cfg; }).catch(() => {}),
    loadPromotions()
  ]);
  renderOperationMode();
  if (!state.conversations.length) startNewConversation();
  if (!pollingStarted) {
    pollingStarted = true;
    window.setInterval(() => { if (state.user) fetchStatus(); }, 4000);
    window.setInterval(() => { if (state.user) fetchOAuthStatus(); }, 6000);
    window.setInterval(async () => {
      if (state.user && state.activeView === 'inbox') {
        await loadConversations();
        if (state.selectedContact) await selectConversation(state.selectedContact);
      }
    }, 4000);
  }
}

async function initialize() {
  wireEvents();
  try {
    const authRes = await fetch('/api/auth/status');
    const auth = await authRes.json();
    if (!auth.authenticated) {
      showAuthOverlay(Boolean(auth.initialized));
      return;
    }
    state.user = auth.user;
    await bootstrapDashboard();
  } catch (error) {
    console.error(error);
    showToast('No se pudo verificar la sesión local.', true);
  }
}

initialize().catch(error => {
  console.error(error);
  showToast('No se pudo iniciar el CRM local.', true);
});
