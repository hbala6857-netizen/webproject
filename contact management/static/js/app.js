/* ═══════════════════════════════════════════════════════
   ContactVault — app.js
   Complete SPA logic: Home, Add/Edit, Contacts, Search, Delete
   ═══════════════════════════════════════════════════════ */

'use strict';

// ── Avatar palette ────────────────────────────────────────────────────────
const AV = [
  '#3b6bdb','#0c8f6e','#c05621','#7c3ac4',
  '#c41f45','#0b7faa','#5a7a1a','#7a4020',
];
function avColor(name) { return AV[(name?.charCodeAt(0) || 65) % AV.length]; }
function avLetter(name) { return (name || '?')[0].toUpperCase(); }

// Group tag CSS class
function gClass(g) { return 'g-' + (g || 'General'); }

// HTML escape
function esc(v) {
  return String(v ?? '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// Build avatar div
function avDiv(name, cls, extraStyle = '') {
  return `<div class="${cls}" style="background:${avColor(name)};${extraStyle}">${avLetter(name)}</div>`;
}

// ── State ─────────────────────────────────────────────────────────────────
let currentView     = 'home';
let modalContactId  = null;
let confirmCallback = null;
let groupFilter     = 'All';
let tableSearchTimer;

// ── Sidebar toggle ────────────────────────────────────────────────────────
function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('collapsed');
  document.getElementById('mainContent').classList.toggle('expanded');
}

// ── View switching ────────────────────────────────────────────────────────
function switchView(view) {
  document.querySelectorAll('.view').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(el =>
    el.classList.toggle('active', el.dataset.view === view)
  );
  const el = document.getElementById('view-' + view);
  if (el) el.classList.add('active');
  currentView = view;

  if (view === 'home')     loadHome();
  if (view === 'contacts') { groupFilter = 'All'; loadContacts(); }
  if (view === 'delete')   loadDeleteView();
  if (view === 'search')   {
    setTimeout(() => document.getElementById('search-hero-input')?.focus(), 100);
  }
  if (view === 'add' && !document.getElementById('edit-id').value) resetForm();
}

// ── API helper ────────────────────────────────────────────────────────────
async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...opts
  });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(e.error || res.statusText);
  }
  return res.json();
}

// ── Toast ─────────────────────────────────────────────────────────────────
function toast(msg, type = 'ok') {
  const c = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast-item ${type}`;
  el.innerHTML = `<div class="toast-dot"></div><span>${esc(msg)}</span>`;
  c.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

// ── Confirm dialog ────────────────────────────────────────────────────────
function showConfirm(title, msg, onOk) {
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-msg').textContent   = msg;
  confirmCallback = onOk;
  document.getElementById('confirm-bg').classList.add('open');
}
function closeConfirm() {
  document.getElementById('confirm-bg').classList.remove('open');
  confirmCallback = null;
}
document.getElementById('confirm-ok-btn').addEventListener('click', () => {
  if (confirmCallback) confirmCallback();
  closeConfirm();
});

// ════════════════════════════════════════════════════
//  HOME VIEW
// ════════════════════════════════════════════════════
async function loadHome() {
  let contacts = [];
  try { contacts = await api('/api/contacts'); } catch {}

  // Stats
  document.getElementById('s-total').textContent = contacts.length;
  document.getElementById('s-phone').textContent = contacts.filter(c => c.phone).length;
  document.getElementById('s-email').textContent = contacts.filter(c => c.email).length;
  document.getElementById('s-addr').textContent  = contacts.filter(c => c.address).length;
  document.getElementById('sb-count').textContent = contacts.length;

  // Set avatar letter for user
  const uname = document.getElementById('user-name')?.textContent || 'A';
  const uav   = document.getElementById('user-avatar');
  if (uav) uav.textContent = uname[0].toUpperCase();

  // Recent contacts (last 6)
  const recEl = document.getElementById('recent-list');
  const recent = [...contacts].reverse().slice(0, 6);
  if (!recent.length) {
    recEl.innerHTML = `<div style="padding:20px;color:var(--text3);font-size:13px;text-align:center">No contacts yet — start adding some!</div>`;
  } else {
    recEl.innerHTML = recent.map(c => `
      <div class="recent-item" onclick="openModal(${c.id})">
        ${avDiv(c.name, 'ri-av')}
        <div class="ri-info">
          <div class="ri-name">${esc(c.name)}</div>
          <div class="ri-sub">${esc(c.phone || c.email || 'No details')}</div>
        </div>
        <span class="ri-tag ${gClass(c.group)}">${esc(c.group||'General')}</span>
      </div>`).join('');
  }

  // Groups
  const counts = {};
  contacts.forEach(c => { const g = c.group || 'General'; counts[g] = (counts[g]||0)+1; });
  const gg = document.getElementById('group-grid');
  gg.innerHTML = Object.entries(counts).length
    ? Object.entries(counts).map(([g, n]) => `
        <div class="group-card" onclick="openGroupView('${g}')">
          <div class="gc-count">${n}</div>
          <div class="gc-name">${esc(g)}</div>
        </div>`).join('')
    : `<div style="color:var(--text3);font-size:13px;grid-column:1/-1">No groups yet</div>`;
}

function openGroupView(group) {
  groupFilter = group;
  switchView('contacts');
  setTimeout(() => {
    document.querySelectorAll('.ftab').forEach(t =>
      t.classList.toggle('active', t.dataset.g === group)
    );
    loadContacts();
  }, 60);
}

// Quick search (home)
let qsTimer;
function quickSearch() {
  clearTimeout(qsTimer);
  qsTimer = setTimeout(async () => {
    const q = document.getElementById('qs-input').value.trim().toLowerCase();
    const resultsEl = document.getElementById('qs-results');
    if (!q) { resultsEl.innerHTML = ''; return; }
    let contacts = [];
    try { contacts = await api(`/api/contacts?search=${encodeURIComponent(q)}`); } catch {}
    if (!contacts.length) {
      resultsEl.innerHTML = `<div style="padding:10px;color:var(--text3);font-size:12.5px">No results</div>`;
      return;
    }
    resultsEl.innerHTML = contacts.slice(0, 5).map(c => `
      <div class="qs-item" onclick="openModal(${c.id})">
        ${avDiv(c.name, 'qs-av')}
        <div>
          <div class="qs-name">${esc(c.name)}</div>
          <div class="qs-detail">${esc(c.phone || c.email || '—')}</div>
        </div>
      </div>`).join('');
  }, 250);
}

// ════════════════════════════════════════════════════
//  CONTACTS TABLE VIEW
// ════════════════════════════════════════════════════
function debounceTableSearch() {
  clearTimeout(tableSearchTimer);
  tableSearchTimer = setTimeout(loadContacts, 300);
}

function setGroupFilter(btn) {
  document.querySelectorAll('.ftab').forEach(t => t.classList.remove('active'));
  btn.classList.add('active');
  groupFilter = btn.dataset.g;
  loadContacts();
}

async function loadContacts() {
  const q = (document.getElementById('table-search')?.value || '').trim();
  const params = new URLSearchParams();
  if (q) params.set('search', q);
  if (groupFilter && groupFilter !== 'All') params.set('group', groupFilter);

  let contacts = [];
  try { contacts = await api('/api/contacts?' + params); } catch {}

  const sub = document.getElementById('contacts-sub');
  if (sub) sub.textContent = `${contacts.length} contact${contacts.length !== 1 ? 's' : ''}`;

  const tbody  = document.getElementById('contacts-tbody');
  const emptyEl = document.getElementById('empty-contacts');

  if (!contacts.length) {
    tbody.innerHTML    = '';
    emptyEl.style.display = '';
    return;
  }
  emptyEl.style.display = 'none';

  tbody.innerHTML = contacts.map(c => `
    <tr>
      <td>
        <div class="td-contact">
          ${avDiv(c.name, 'td-av')}
          <div>
            <div class="td-name">${esc(c.name)}</div>
            <div class="td-added">${esc(c.created_at || '')}</div>
          </div>
        </div>
      </td>
      <td class="td-muted">${esc(c.phone || '—')}</td>
      <td class="td-muted">${esc(c.email || '—')}</td>
      <td><span class="gtag ${gClass(c.group)}">${esc(c.group||'General')}</span></td>
      <td class="td-muted">${esc(c.created_at || '—')}</td>
      <td>
        <div class="td-actions">
          <button class="ico-btn" title="View"   onclick="openModal(${c.id})">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
          </button>
          <button class="ico-btn" title="Edit"   onclick="startEdit(${c.id})">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4z"/></svg>
          </button>
          <button class="ico-btn del" title="Delete" onclick="confirmDeleteOne(${c.id},'${esc(c.name)}')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
          </button>
        </div>
      </td>
    </tr>`).join('');
}

// ════════════════════════════════════════════════════
//  ADD / EDIT FORM
// ════════════════════════════════════════════════════
function resetForm() {
  document.getElementById('edit-id').value = '';
  ['f-name','f-phone','f-email','f-addr','f-notes'].forEach(id => {
    document.getElementById(id).value = '';
  });
  document.getElementById('form-err').textContent  = '';
  document.getElementById('form-title').textContent = 'Add New Contact';
  document.getElementById('save-btn-text').textContent = 'Save Contact';
  document.querySelectorAll('.gp').forEach(p =>
    p.classList.toggle('active', p.dataset.g === 'General')
  );
  updateFormAv();
}

function updateFormAv() {
  const name = document.getElementById('f-name').value.trim();
  const av   = document.getElementById('form-av');
  if (name) {
    av.textContent      = avLetter(name);
    av.style.background = avColor(name);
    av.style.color      = '#fff';
    av.style.border     = 'none';
  } else {
    av.textContent      = '?';
    av.style.background = '';
    av.style.color      = '';
    av.style.border     = '';
  }
}

function pickGroup(btn) {
  document.querySelectorAll('.gp').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
}

function activeGroup() {
  return document.querySelector('.gp.active')?.dataset.g || 'General';
}

async function saveContact() {
  const id   = document.getElementById('edit-id').value;
  const name = document.getElementById('f-name').value.trim();
  const errEl = document.getElementById('form-err');

  if (!name) { errEl.textContent = '⚠ Full Name is required.'; return; }
  errEl.textContent = '';

  const payload = {
    name,
    phone:   document.getElementById('f-phone').value.trim(),
    email:   document.getElementById('f-email').value.trim(),
    address: document.getElementById('f-addr').value.trim(),
    notes:   document.getElementById('f-notes').value.trim(),
    group:   activeGroup(),
  };

  try {
    if (id) {
      await api(`/api/contacts/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      toast('Contact updated successfully ✓');
    } else {
      await api('/api/contacts', { method: 'POST', body: JSON.stringify(payload) });
      toast('Contact saved successfully ✓');
    }
    resetForm();
    switchView('contacts');
    loadHome();
  } catch (e) {
    errEl.textContent = '⚠ ' + e.message;
  }
}

async function startEdit(id) {
  let contacts = [];
  try { contacts = await api('/api/contacts'); } catch {}
  const c = contacts.find(x => x.id === id);
  if (!c) return;

  document.getElementById('edit-id').value      = c.id;
  document.getElementById('f-name').value       = c.name    || '';
  document.getElementById('f-phone').value      = c.phone   || '';
  document.getElementById('f-email').value      = c.email   || '';
  document.getElementById('f-addr').value       = c.address || '';
  document.getElementById('f-notes').value      = c.notes   || '';
  document.getElementById('form-title').textContent    = 'Edit Contact';
  document.getElementById('save-btn-text').textContent = 'Update Contact';

  document.querySelectorAll('.gp').forEach(p =>
    p.classList.toggle('active', p.dataset.g === (c.group || 'General'))
  );
  updateFormAv();
  switchView('add');
}

// ════════════════════════════════════════════════════
//  SEARCH VIEW
// ════════════════════════════════════════════════════
let heroSearchTimer;
function doHeroSearch() {
  clearTimeout(heroSearchTimer);
  heroSearchTimer = setTimeout(runHeroSearch, 300);
}

async function runHeroSearch() {
  const q = document.getElementById('search-hero-input').value.trim();
  const hint   = document.getElementById('sh-hint');
  const clearBtn = document.getElementById('clear-search-btn');
  const resultsEl = document.getElementById('search-results');
  const emptyEl   = document.getElementById('empty-search');

  clearBtn.style.display = q ? '' : 'none';

  if (!q) {
    hint.textContent        = 'Start typing to search across all contacts';
    resultsEl.innerHTML     = '';
    emptyEl.style.display   = 'none';
    return;
  }

  let contacts = [];
  try { contacts = await api(`/api/contacts?search=${encodeURIComponent(q)}`); } catch {}

  hint.textContent = `${contacts.length} result${contacts.length !== 1 ? 's' : ''} for "${q}"`;

  if (!contacts.length) {
    resultsEl.innerHTML = '';
    document.getElementById('no-results-text').textContent = `No contacts match "${q}"`;
    emptyEl.style.display = '';
    return;
  }
  emptyEl.style.display = 'none';

  resultsEl.innerHTML = contacts.map(c => `
    <div class="sr-card" onclick="openModal(${c.id})">
      ${avDiv(c.name, 'sr-av')}
      <div class="sr-body">
        <div class="sr-name">${esc(c.name)}</div>
        <div class="sr-detail">${esc([c.phone, c.email].filter(Boolean).join(' · ') || 'No details')}</div>
        <div class="sr-tag"><span class="gtag ${gClass(c.group)}">${esc(c.group||'General')}</span></div>
      </div>
    </div>`).join('');
}

function clearHeroSearch() {
  document.getElementById('search-hero-input').value = '';
  document.getElementById('search-results').innerHTML = '';
  document.getElementById('empty-search').style.display = 'none';
  document.getElementById('sh-hint').textContent = 'Start typing to search across all contacts';
  document.getElementById('clear-search-btn').style.display = 'none';
  document.getElementById('search-hero-input').focus();
}

// ════════════════════════════════════════════════════
//  DELETE VIEW
// ════════════════════════════════════════════════════
let selectedIds = new Set();

async function loadDeleteView() {
  selectedIds.clear();
  updateBulkBtn();

  let contacts = [];
  try { contacts = await api('/api/contacts'); } catch {}

  const listEl  = document.getElementById('del-list');
  const emptyEl = document.getElementById('empty-delete');

  if (!contacts.length) {
    listEl.innerHTML      = '';
    emptyEl.style.display = '';
    return;
  }
  emptyEl.style.display = 'none';

  listEl.innerHTML = contacts.map(c => `
    <div class="del-item" id="di-${c.id}" onclick="toggleDel(${c.id})">
      <div class="del-chk" id="chk-${c.id}"></div>
      ${avDiv(c.name, 'del-av')}
      <div class="del-info">
        <div class="del-name">${esc(c.name)}</div>
        <div class="del-sub">${esc([c.phone, c.email].filter(Boolean).join(' · ') || 'No details')}</div>
      </div>
      <span class="gtag ${gClass(c.group)}">${esc(c.group||'General')}</span>
    </div>`).join('');
}

function toggleDel(id) {
  if (selectedIds.has(id)) {
    selectedIds.delete(id);
    document.getElementById('di-' + id)?.classList.remove('checked');
    const chk = document.getElementById('chk-' + id);
    if (chk) { chk.classList.remove('on'); chk.textContent = ''; }
  } else {
    selectedIds.add(id);
    document.getElementById('di-' + id)?.classList.add('checked');
    const chk = document.getElementById('chk-' + id);
    if (chk) { chk.classList.add('on'); chk.textContent = '✓'; }
  }
  updateBulkBtn();
}

function updateBulkBtn() {
  const btn = document.getElementById('bulk-del-btn');
  if (btn) btn.style.display = selectedIds.size ? '' : 'none';
  const cnt = document.getElementById('sel-count');
  if (cnt) cnt.textContent = selectedIds.size;
}

function selectAllDelete() {
  document.querySelectorAll('.del-item').forEach(el => {
    const id = parseInt(el.id.replace('di-', ''));
    if (!isNaN(id)) {
      selectedIds.add(id);
      el.classList.add('checked');
      const chk = document.getElementById('chk-' + id);
      if (chk) { chk.classList.add('on'); chk.textContent = '✓'; }
    }
  });
  updateBulkBtn();
}

function clearDeleteSelection() {
  selectedIds.clear();
  document.querySelectorAll('.del-item').forEach(el => el.classList.remove('checked'));
  document.querySelectorAll('.del-chk').forEach(chk => { chk.classList.remove('on'); chk.textContent = ''; });
  updateBulkBtn();
}

function bulkDelete() {
  if (!selectedIds.size) return;
  showConfirm(
    'Delete Contacts?',
    `You are about to permanently delete ${selectedIds.size} contact(s). This cannot be undone.`,
    async () => {
      try {
        const res = await api('/api/contacts/bulk-delete', {
          method: 'POST',
          body: JSON.stringify({ ids: [...selectedIds] })
        });
        toast(`${res.deleted} contact(s) deleted`);
        loadDeleteView();
        loadHome();
      } catch (e) {
        toast(e.message, 'err');
      }
    }
  );
}

function confirmDeleteOne(id, name) {
  showConfirm(
    'Delete Contact?',
    `"${name}" will be permanently removed from your vault.`,
    async () => {
      try {
        await api(`/api/contacts/${id}`, { method: 'DELETE' });
        toast(`"${name}" deleted`);
        loadContacts();
        loadHome();
      } catch (e) {
        toast(e.message, 'err');
      }
    }
  );
}

// ════════════════════════════════════════════════════
//  CONTACT DETAIL MODAL
// ════════════════════════════════════════════════════
async function openModal(id) {
  let contacts = [];
  try { contacts = await api('/api/contacts'); } catch {}
  const c = contacts.find(x => x.id === id);
  if (!c) return;

  modalContactId = id;

  const av = document.getElementById('modal-av');
  av.textContent      = avLetter(c.name);
  av.style.background = avColor(c.name);

  document.getElementById('modal-cname').textContent = c.name;
  const tag = document.getElementById('modal-gtag');
  tag.textContent = c.group || 'General';
  tag.className   = `modal-group-tag ${gClass(c.group)}`;

  const rows = [
    ['Phone',   c.phone   || '—'],
    ['Email',   c.email   || '—'],
    ['Address', c.address || '—'],
    ['Added',   c.created_at || '—'],
    ...(c.notes ? [['Notes', c.notes]] : []),
  ];

  document.getElementById('modal-details').innerHTML = rows.map(([l, v]) => `
    <div class="md-row">
      <span class="md-label">${esc(l)}</span>
      <span class="md-val">${esc(v)}</span>
    </div>`).join('');

  document.getElementById('modal-bg').classList.add('open');
}

function closeModal() {
  document.getElementById('modal-bg')?.classList.remove('open');
  modalContactId = null;
}

function editFromModal() {
  const id = modalContactId;
  closeModal();
  if (id) startEdit(id);
}

function deleteFromModal() {
  const id   = modalContactId;
  const name = document.getElementById('modal-cname').textContent;
  closeModal();
  if (id) confirmDeleteOne(id, name);
}

// ── Keyboard shortcuts ────────────────────────────────────────────────────
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeModal(); closeConfirm(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault(); switchView('search');
  }
});

// ── Boot ──────────────────────────────────────────────────────────────────
switchView('home');