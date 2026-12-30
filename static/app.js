/* Folio — 100% Private, Offline-First, Device-Only Notes Workspace (No Sign-In) */
(function () {
  const DB_NAME = 'folio_local_db';
  const DB_VERSION = 1;
  const STORE_NAME = 'workspace';
  const LS_KEY = 'folio_workspace_v1';
  const THEME_KEY = 'folio_theme_v1';

  const uid = () => 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  const isMobile = () => window.innerWidth <= 780;

  function sampleData() {
    const now = Date.now();
    const min = 60 * 1000;
    const hr = 60 * min;
    const day = 24 * hr;
    return {
      folders: [
        { id: 'f_start', name: 'Getting Started', parentId: '', createdAt: now - 3 * day, updatedAt: now - day },
        { id: 'f_work', name: 'Projects', parentId: '', createdAt: now - 5 * day, updatedAt: now - 2 * hr },
        { id: 'f_refs', name: 'Bookmarks & Links', parentId: 'f_work', createdAt: now - 4 * day, updatedAt: now - hr },
        { id: 'f_journal', name: 'Personal', parentId: '', createdAt: now - 7 * day, updatedAt: now - 2 * day },
      ],
      notes: [
        {
          id: 'n_welcome',
          title: 'Welcome to Folio',
          folderId: 'f_start',
          tags: ['guide', 'tips'],
          isPinned: true,
          status: 'active',
          createdAt: now - 2 * day,
          updatedAt: now - 10 * min,
          content:
            '# Welcome to Folio\n\n' +
            'Your **100% private, offline notes app** — saved directly on your phone with **no sign-in required**.\n\n' +
            '## Try These Features\n\n' +
            '- **Formatting bar** — **Bold**, *Italic*, <u>Underline</u>, ~~Strike~~, and <mark>Highlights</mark> in one tap.\n' +
            '- **Easy links & URLs** — tap **🔗 Link** (or paste a URL directly over selected text!), type bare links like https://github.com, or jump between pages with [[Saved Bookmarks]].\n' +
            '- **Interactive checklists** — tap boxes right here in Preview!\n' +
            '- **Templates & tables** — create Meeting Notes, Daily Plans, or tables anytime.\n' +
            '- **Install as an app** — works offline even in Airplane Mode.\n\n' +
            '> **Privacy tip:** Everything stays only on this device. Use the **Backup** button in the top bar occasionally to save a `.zip` or `.json` copy.\n\n' +
            '### Try tapping these checkboxes\n\n' +
            '- [x] Open Folio with zero login\n' +
            '- [ ] Tap the **Write** button to edit this note\n' +
            '- [ ] Tap **↗ Links** above to see every link on this page\n' +
            '- [ ] Install Folio to your Home Screen\n',
        },
        {
          id: 'n_links',
          title: 'Saved Bookmarks',
          folderId: 'f_refs',
          tags: ['links', 'reference'],
          isPinned: true,
          status: 'active',
          createdAt: now - 3 * day,
          updatedAt: now - 2 * hr,
          content:
            '# Saved Bookmarks\n\n' +
            'Keep all your important URLs neatly organized and searchable:\n\n' +
            '| Site | Link |\n' +
            '| :--- | :--- |\n' +
            '| GitHub | https://github.com |\n' +
            '| Wikipedia | https://wikipedia.org |\n' +
            '| Google | https://google.com |\n\n' +
            'Back to [[Welcome to Folio]]\n',
        },
        {
          id: 'n_daily',
          title: 'Daily Checklist',
          folderId: 'f_journal',
          tags: ['daily', 'personal'],
          isPinned: false,
          status: 'active',
          createdAt: now - day,
          updatedAt: now - 4 * hr,
          content:
            '# Daily Checklist\n\n' +
            '## Today\n' +
            '- [ ] Plan top 3 priorities\n' +
            '- [ ] Review saved links\n' +
            '- [ ] Take a short walk\n\n' +
            '> <mark>Focus on one thing at a time.</mark>\n',
        },
      ],
    };
  }

  /* --- Storage (IndexedDB primary + localStorage backup) --- */
  function openIdb() {
    return new Promise((resolve) => {
      if (!('indexedDB' in window)) return resolve(null);
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_e) {
        resolve(null);
      }
    });
  }

  async function loadData() {
    const db = await openIdb();
    if (db) {
      const fromIdb = await new Promise((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const req = tx.objectStore(STORE_NAME).get('data');
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch (_e) {
          resolve(null);
        }
      });
      if (fromIdb && Array.isArray(fromIdb.notes) && Array.isArray(fromIdb.folders)) {
        return fromIdb;
      }
    }
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.notes) && Array.isArray(parsed.folders)) return parsed;
      }
    } catch (_e) {}
    const seed = sampleData();
    await persistData(seed);
    return seed;
  }

  let _idbPromise = null;
  async function persistData(payload) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(payload));
    } catch (_e) {}
    try {
      if (!_idbPromise) _idbPromise = openIdb();
      const db = await _idbPromise;
      if (db) {
        await new Promise((resolve) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(payload, 'data');
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        });
      }
    } catch (_e) {}
  }

  /* --- App State --- */
  const state = {
    folders: [],
    notes: [],
    view: 'all', // all | pinned | archived | trashed | folder
    activeFolderId: '',
    expandedFolders: new Set(),
    selectedTags: new Set(),
    search: '',
    sortBy: 'updated',
    selectedNoteId: '',
    editorMode: isMobile() ? 'preview' : 'split',
    linksOpen: false,
    mobileShowEditor: false,
    sidebarOpen: false,
    deferredInstallPrompt: null,
    saveTimer: null,
  };

  /* --- DOM refs --- */
  const $ = (id) => document.getElementById(id);
  const el = {
    sidebar: $('sidebar'),
    backdrop: $('sidebar-backdrop'),
    sidebarViews: $('sidebar-views'),
    sidebarFolders: $('sidebar-folders'),
    sidebarTags: $('sidebar-tags'),
    btnClearTags: $('btn-clear-tags'),
    noteListPane: $('note-list-pane'),
    listHeading: $('list-heading'),
    listSub: $('list-sub'),
    noteListBody: $('note-list-body'),
    editorPane: $('editor-pane'),
    editorEmpty: $('editor-empty'),
    editorActive: $('editor-active'),
    noteTitle: $('note-title'),
    noteFolder: $('note-folder'),
    noteTags: $('note-tags'),
    btnPin: $('btn-pin'),
    btnArchive: $('btn-archive'),
    btnRestore: $('btn-restore'),
    btnTrash: $('btn-trash'),
    btnDeleteForever: $('btn-delete-forever'),
    btnExportMd: $('btn-export-md'),
    writeWrap: $('write-wrap'),
    previewWrap: $('preview-wrap'),
    editor: $('md-editor'),
    preview: $('md-preview'),
    linksPanel: $('links-panel'),
    btnLinksToggle: $('btn-links-toggle'),
    statusStats: $('status-stats'),
    statusSave: $('status-save'),
    searchInput: $('search-input'),
    searchClear: $('search-clear'),
    fabNew: $('fab-new'),
    btnInstall: $('btn-install'),
    modalRoot: $('modal-root'),
    toast: $('toast'),
  };

  /* --- Helpers --- */
  let toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), 2300);
  }

  function safeFilename(name, fallback = 'note') {
    return (
      String(name || '')
        .trim()
        .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '')
        .replace(/\s+/g, '-')
        .replace(/^[.-_]+|[.-_]+$/g, '')
        .slice(0, 80) || fallback
    );
  }

  function relativeTime(ts) {
    const secs = Math.max(0, Math.floor((Date.now() - (ts || Date.now())) / 1000));
    if (secs < 45) return 'Just now';
    if (secs < 3600) return Math.floor(secs / 60) + 'm ago';
    if (secs < 86400) return Math.floor(secs / 3600) + 'h ago';
    const days = Math.floor(secs / 86400);
    if (days === 1) return 'Yesterday';
    if (days < 7) return days + 'd ago';
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function snippet(content) {
    const s = String(content || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[#>*_`~\[\]\(\)|-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!s) return 'Empty note';
    return s.length > 96 ? s.slice(0, 96) + '…' : s;
  }

  function wordStats(content) {
    const t = String(content || '').trim();
    if (!t) return '0 words · 0 chars';
    const words = t.split(/\s+/).length;
    const mins = Math.max(1, Math.round(words / 220));
    return `${words.toLocaleString()} words · ${t.length.toLocaleString()} chars · ${mins} min`;
  }

  function normalizeTags(raw) {
    const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[,;\n]+/);
    const seen = new Set();
    const out = [];
    for (const item of arr) {
      const cleaned = String(item || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(cleaned);
      if (out.length >= 20) break;
    }
    return out;
  }

  function folderMap() {
    return new Map(state.folders.map((f) => [f.id, f]));
  }

  function folderDescendants(id) {
    const set = new Set([id]);
    const q = [id];
    while (q.length) {
      const cur = q.shift();
      for (const f of state.folders) {
        if (f.parentId === cur && !set.has(f.id)) {
          set.add(f.id);
          q.push(f.id);
        }
      }
    }
    return set;
  }

  function folderPathParts(id) {
    const map = folderMap();
    const parts = [];
    const seen = new Set();
    let cur = id;
    while (cur && map.has(cur) && !seen.has(cur)) {
      seen.add(cur);
      const f = map.get(cur);
      parts.push(f.name);
      cur = f.parentId;
    }
    return parts.reverse();
  }

  function currentNote() {
    return state.notes.find((n) => n.id === state.selectedNoteId) || null;
  }

  function scheduleSave() {
    el.statusSave.textContent = 'Saving…';
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(async () => {
      await persistData({ folders: state.folders, notes: state.notes });
      el.statusSave.textContent = 'Saved on this device';
    }, 220);
  }

  async function saveNow(showToast = false) {
    clearTimeout(state.saveTimer);
    await persistData({ folders: state.folders, notes: state.notes });
    el.statusSave.textContent = 'Saved on this device';
    if (showToast) toast('Saved');
  }

  /* --- Filtering --- */
  function filteredNotes() {
    const q = state.search.trim().toLowerCase();
    const tags = [...state.selectedTags].map((t) => t.toLowerCase());
    const out = state.notes.filter((n) => {
      if (state.view === 'archived') {
        if (n.status !== 'archived') return false;
      } else if (state.view === 'trashed') {
        if (n.status !== 'trashed') return false;
      } else if (state.view === 'pinned') {
        if (n.status !== 'active' || !n.isPinned) return false;
      } else if (state.view === 'folder') {
        if (n.status !== 'active') return false;
        if (state.activeFolderId === '__unfiled__') {
          if (n.folderId) return false;
        } else {
          if (!folderDescendants(state.activeFolderId).has(n.folderId)) return false;
        }
      } else {
        if (n.status !== 'active') return false;
      }

      if (tags.length) {
        const nt = new Set((n.tags || []).map((t) => t.toLowerCase()));
        if (!tags.every((t) => nt.has(t))) return false;
      }
      if (q) {
        const hay = (n.title + '\n' + n.content + '\n' + (n.tags || []).join(' ')).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    out.sort((a, b) => {
      if (state.view !== 'archived' && state.view !== 'trashed' && a.isPinned !== b.isPinned) {
        return a.isPinned ? -1 : 1;
      }
      if (state.sortBy === 'title') return a.title.localeCompare(b.title);
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    return out;
  }

  function tagCounts() {
    const counts = new Map();
    const labels = new Map();
    for (const n of state.notes) {
      if (n.status !== 'active') continue;
      for (const t of n.tags || []) {
        const k = t.toLowerCase();
        counts.set(k, (counts.get(k) || 0) + 1);
        if (!labels.has(k)) labels.set(k, t);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || labels.get(a[0]).localeCompare(labels.get(b[0])))
      .map(([k, count]) => ({ tag: labels.get(k), count }));
  }

  /* --- Render Functions --- */
  function applyResponsive() {
    el.sidebar.classList.toggle('open', state.sidebarOpen);
    el.backdrop.classList.toggle('open', state.sidebarOpen);
    el.noteListPane.classList.toggle('mobile-hidden', state.mobileShowEditor);
    el.editorPane.classList.toggle('mobile-hidden', !state.mobileShowEditor);
    el.fabNew.classList.toggle('hidden', state.mobileShowEditor);
  }

  function applyEditorMode() {
    document.querySelectorAll('.mode-switch button').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === state.editorMode);
    });
    const showWrite = state.editorMode === 'write' || state.editorMode === 'split';
    const showPreview = state.editorMode === 'preview' || state.editorMode === 'split';
    el.writeWrap.classList.toggle('hidden', !showWrite);
    el.writeWrap.classList.toggle('no-border', !showPreview);
    el.previewWrap.classList.toggle('hidden', !showPreview);
  }

  function renderSidebar() {
    const active = state.notes.filter((n) => n.status === 'active').length;
    const pinned = state.notes.filter((n) => n.status === 'active' && n.isPinned).length;
    const archived = state.notes.filter((n) => n.status === 'archived').length;
    const trashed = state.notes.filter((n) => n.status === 'trashed').length;
    const unfiled = state.notes.filter((n) => n.status === 'active' && !n.folderId).length;

    const views = [
      { key: 'all', label: 'All Notes', count: active, icon: '📝' },
      { key: 'pinned', label: 'Pinned', count: pinned, icon: '📌' },
      { key: 'archived', label: 'Archive', count: archived, icon: '📦' },
      { key: 'trashed', label: 'Trash', count: trashed, icon: '🗑' },
    ];
    el.sidebarViews.innerHTML = '';
    for (const v of views) {
      const row = document.createElement('div');
      row.className = 'nav-item' + (state.view === v.key ? ' active' : '');
      row.innerHTML = `<div class="nav-item-left"><span>${v.icon}</span><span>${v.label}</span></div><span class="badge">${v.count}</span>`;
      row.onclick = () => selectView(v.key, '');
      el.sidebarViews.appendChild(row);
    }

    // Nested folder tree
    const byParent = new Map();
    for (const f of state.folders) {
      const p = f.parentId || '';
      if (!byParent.has(p)) byParent.set(p, []);
      byParent.get(p).push(f);
    }
    for (const arr of byParent.values()) arr.sort((a, b) => a.name.localeCompare(b.name));

    el.sidebarFolders.innerHTML = '';
    const esc = window.FolioMarkdown.escHtml;
    function walk(parentId, depth) {
      for (const f of byParent.get(parentId) || []) {
        const children = byParent.get(f.id) || [];
        const exp = state.expandedFolders.has(f.id);
        const desc = folderDescendants(f.id);
        const count = state.notes.filter((n) => n.status === 'active' && desc.has(n.folderId)).length;
        const row = document.createElement('div');
        row.className = 'nav-item folder-row' + (state.view === 'folder' && state.activeFolderId === f.id ? ' active' : '');
        row.style.paddingLeft = (8 + depth * 14) + 'px';

        const left = document.createElement('div');
        left.className = 'nav-item-left';
        if (children.length) {
          const chev = document.createElement('button');
          chev.textContent = exp ? '▾' : '▸';
          chev.style.cssText = 'width:16px;font-size:12px;opacity:0.7;padding:0;';
          chev.onclick = (e) => {
            e.stopPropagation();
            if (exp) state.expandedFolders.delete(f.id);
            else state.expandedFolders.add(f.id);
            renderSidebar();
          };
          left.appendChild(chev);
        } else {
          const sp = document.createElement('span');
          sp.style.width = '14px';
          left.appendChild(sp);
        }
        const lbl = document.createElement('span');
        lbl.innerHTML = `📁 ${esc(f.name)}`;
        left.appendChild(lbl);
        left.onclick = () => selectView('folder', f.id);

        const right = document.createElement('div');
        right.style.cssText = 'display:flex;align-items:center;gap:4px;';
        const badge = document.createElement('span');
        badge.className = 'badge';
        badge.textContent = String(count);
        const actions = document.createElement('div');
        actions.className = 'folder-actions';

        const moreBtn = document.createElement('button');
        moreBtn.textContent = '⋯';
        moreBtn.style.cssText = 'font-size:15px;padding:0 3px;';
        moreBtn.title = 'Folder options';
        moreBtn.onclick = (e) => {
          e.stopPropagation();
          openFolderMenuModal(f);
        };
        actions.appendChild(moreBtn);
        right.append(badge, actions);

        row.append(left, right);
        el.sidebarFolders.appendChild(row);
        if (children.length && exp) walk(f.id, depth + 1);
      }
    }
    walk('', 0);

    if (unfiled > 0 || !state.folders.length) {
      const row = document.createElement('div');
      row.className = 'nav-item' + (state.view === 'folder' && state.activeFolderId === '__unfiled__' ? ' active' : '');
      row.innerHTML = `<div class="nav-item-left"><span>📥</span><span>Unfiled</span></div><span class="badge">${unfiled}</span>`;
      row.onclick = () => selectView('folder', '__unfiled__');
      el.sidebarFolders.appendChild(row);
    }

    // Tags
    el.btnClearTags.classList.toggle('hidden', state.selectedTags.size === 0);
    el.sidebarTags.innerHTML = '';
    const tc = tagCounts();
    if (!tc.length) {
      el.sidebarTags.innerHTML = '<span style="font-size:12px;color:var(--muted);padding:2px;">No tags yet</span>';
    } else {
      const activeLower = new Set([...state.selectedTags].map((t) => t.toLowerCase()));
      for (const { tag, count } of tc) {
        const pill = document.createElement('span');
        pill.className = 'tag-pill' + (activeLower.has(tag.toLowerCase()) ? ' active' : '');
        pill.textContent = `#${tag} (${count})`;
        pill.onclick = () => {
          const match = [...state.selectedTags].find((x) => x.toLowerCase() === tag.toLowerCase());
          if (match) state.selectedTags.delete(match);
          else state.selectedTags.add(tag);
          if (state.view === 'archived' || state.view === 'trashed') state.view = 'all';
          state.sidebarOpen = false;
          renderAll();
        };
        el.sidebarTags.appendChild(pill);
      }
    }
  }

  function renderNoteList() {
    const items = filteredNotes();
    const titles = { all: 'All Notes', pinned: 'Pinned', archived: 'Archive', trashed: 'Trash' };
    let heading = titles[state.view] || 'Notes';
    if (state.view === 'folder') {
      heading = state.activeFolderId === '__unfiled__'
        ? 'Unfiled'
        : (folderMap().get(state.activeFolderId)?.name || 'Folder');
    }
    el.listHeading.textContent = heading;
    let sub = `${items.length} note${items.length === 1 ? '' : 's'}`;
    if (state.selectedTags.size) sub += ' · ' + [...state.selectedTags].map((t) => '#' + t).join(', ');
    el.listSub.textContent = sub;

    el.noteListBody.innerHTML = '';
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `<div>${state.search || state.selectedTags.size ? 'No matching notes.' : 'No notes here yet.'}</div>`;
      if (state.view !== 'archived' && state.view !== 'trashed' && !state.search) {
        const btn = document.createElement('button');
        btn.className = 'outline-btn';
        btn.textContent = '+ New Note';
        btn.onclick = () => createNote();
        empty.appendChild(btn);
      }
      el.noteListBody.appendChild(empty);
      return;
    }

    const showGroups = state.view !== 'archived' && state.view !== 'trashed';
    const pinned = showGroups ? items.filter((n) => n.isPinned) : [];
    const rest = showGroups ? items.filter((n) => !n.isPinned) : items;

    const addCard = (n) => {
      const card = document.createElement('div');
      card.className = 'note-card' + (n.id === state.selectedNoteId ? ' active' : '');
      const esc = window.FolioMarkdown.escHtml;
      const tagsHtml = (n.tags || []).slice(0, 2).map((t) => `<span class="mini-tag">#${esc(t)}</span>`).join('');
      const more = (n.tags || []).length > 2 ? `<span style="font-size:10px;opacity:0.7;">+${n.tags.length - 2}</span>` : '';
      card.innerHTML =
        `<div class="note-card-top"><div class="note-card-title">${esc(n.title || 'Untitled Note')}</div>${n.isPinned ? '<span style="color:var(--pin);font-size:13px;">📌</span>' : ''}</div>` +
        `<div class="note-card-snippet">${esc(snippet(n.content))}</div>` +
        `<div class="note-card-meta"><span>${relativeTime(n.updatedAt)}</span><div style="display:flex;gap:3px;overflow:hidden;">${tagsHtml}${more}</div></div>`;
      card.onclick = () => {
        state.selectedNoteId = n.id;
        state.mobileShowEditor = true;
        renderAll();
      };
      el.noteListBody.appendChild(card);
    };

    if (pinned.length) {
      const lbl = document.createElement('div');
      lbl.className = 'list-group-label';
      lbl.textContent = 'Pinned';
      el.noteListBody.appendChild(lbl);
      pinned.forEach(addCard);
      if (rest.length) {
        const lbl2 = document.createElement('div');
        lbl2.className = 'list-group-label';
        lbl2.textContent = 'Notes';
        el.noteListBody.appendChild(lbl2);
      }
    }
    rest.forEach(addCard);
  }

  function renderFolderSelect(selectedId) {
    el.noteFolder.innerHTML = '<option value="">Unfiled</option>';
    const byParent = new Map();
    for (const f of state.folders) {
      const p = f.parentId || '';
      if (!byParent.has(p)) byParent.set(p, []);
      byParent.get(p).push(f);
    }
    for (const arr of byParent.values()) arr.sort((a, b) => a.name.localeCompare(b.name));
    function walk(parentId, depth) {
      for (const f of byParent.get(parentId) || []) {
        const opt = document.createElement('option');
        opt.value = f.id;
        opt.textContent = `${'  '.repeat(depth)}${depth ? '└ ' : ''}${f.name}`;
        el.noteFolder.appendChild(opt);
        walk(f.id, depth + 1);
      }
    }
    walk('', 0);
    el.noteFolder.value = folderMap().has(selectedId) ? selectedId : '';
  }

  function renderNoteTags(note) {
    el.noteTags.innerHTML = '';
    for (const t of note.tags || []) {
      const chip = document.createElement('span');
      chip.className = 'tag-pill';
      chip.style.padding = '1px 7px';
      const lbl = document.createElement('span');
      lbl.textContent = `#${t}`;
      const rm = document.createElement('button');
      rm.className = 'tag-chip-rm';
      rm.textContent = '×';
      rm.onclick = () => {
        note.tags = (note.tags || []).filter((x) => x.toLowerCase() !== t.toLowerCase());
        note.updatedAt = Date.now();
        scheduleSave();
        renderSidebar();
        renderNoteList();
        renderNoteTags(note);
      };
      chip.append(lbl, rm);
      el.noteTags.appendChild(chip);
    }
    if ((note.tags || []).length < 20) {
      const inp = document.createElement('input');
      inp.className = 'tag-add-input';
      inp.placeholder = '+ tag';
      inp.maxLength = 40;
      inp.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ',') {
          e.preventDefault();
          const merged = normalizeTags([...(note.tags || []), inp.value]);
          note.tags = merged;
          note.updatedAt = Date.now();
          inp.value = '';
          scheduleSave();
          renderSidebar();
          renderNoteList();
          renderNoteTags(note);
        }
      };
      el.noteTags.appendChild(inp);
    }
  }

  function renderPreview(content) {
    el.preview.innerHTML = window.FolioMarkdown.render(content, state.notes);
    el.statusStats.textContent = wordStats(content);
  }

  function renderLinksPanel() {
    el.linksPanel.classList.toggle('hidden', !state.linksOpen);
    el.btnLinksToggle.classList.toggle('active', state.linksOpen);
    if (!state.linksOpen) return;
    const note = currentNote();
    if (!note) return;
    const { external, internal } = window.FolioMarkdown.extractLinks(note.content, state.notes);
    const esc = window.FolioMarkdown.escHtml;
    el.linksPanel.innerHTML = '';

    if (!external.length && !internal.length) {
      el.linksPanel.innerHTML =
        `<div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;color:var(--muted);">` +
        `<span>No URLs or note links yet. Tap <b>🔗 Link</b> to add one.</span>` +
        `</div>`;
      return;
    }

    if (external.length) {
      const row = document.createElement('div');
      row.className = 'links-row';
      row.innerHTML = '<span class="links-label">Web:</span>';
      for (const item of external) {
        const chip = document.createElement('span');
        chip.className = 'link-chip';
        const a = document.createElement('a');
        a.href = item.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = item.label;
        a.title = item.url;
        const cp = document.createElement('button');
        cp.className = 'link-copy';
        cp.textContent = 'Copy';
        cp.onclick = async () => {
          try { await navigator.clipboard.writeText(item.url); toast('URL copied'); }
          catch (_e) { toast('Could not copy URL'); }
        };
        chip.append(a, cp);
        row.appendChild(chip);
      }
      el.linksPanel.appendChild(row);
    }

    if (internal.length) {
      const row = document.createElement('div');
      row.className = 'links-row';
      row.innerHTML = '<span class="links-label">Notes:</span>';
      for (const item of internal) {
        const chip = document.createElement('span');
        chip.className = 'link-chip';
        const btn = document.createElement('button');
        btn.style.cssText = 'color:var(--accent);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
        btn.textContent = (item.exists ? '📄 ' : '+ ') + item.label;
        btn.onclick = () => openWikiLink(item.noteId, item.exists ? '' : item.target);
        chip.appendChild(btn);
        row.appendChild(chip);
      }
      el.linksPanel.appendChild(row);
    }
  }

  function renderEditor() {
    const note = currentNote();
    if (!note) {
      el.editorEmpty.classList.remove('hidden');
      el.editorActive.classList.add('hidden');
      return;
    }
    el.editorEmpty.classList.add('hidden');
    el.editorActive.classList.remove('hidden');

    if (document.activeElement !== el.noteTitle) el.noteTitle.value = note.title;
    if (document.activeElement !== el.editor) el.editor.value = note.content;
    renderFolderSelect(note.folderId);
    renderNoteTags(note);
    renderPreview(note.content);
    renderLinksPanel();

    el.btnPin.classList.toggle('pinned', Boolean(note.isPinned));
    el.btnArchive.classList.toggle('hidden', note.status !== 'active');
    el.btnTrash.classList.toggle('hidden', note.status === 'trashed');
    el.btnRestore.classList.toggle('hidden', note.status === 'active');
    el.btnDeleteForever.classList.toggle('hidden', note.status !== 'trashed');
    applyEditorMode();
  }

  function renderAll() {
    applyResponsive();
    renderSidebar();
    renderNoteList();
    renderEditor();
  }

  /* --- Navigation & CRUD --- */
  function selectView(view, folderId) {
    state.view = view;
    state.activeFolderId = folderId || '';
    state.sidebarOpen = false;
    state.mobileShowEditor = false;
    const list = filteredNotes();
    if (!list.some((n) => n.id === state.selectedNoteId)) {
      state.selectedNoteId = list[0]?.id || '';
    }
    renderAll();
  }

  function createNote(title = 'Untitled Note', content = '# Untitled Note\n\n', extraTags = []) {
    const now = Date.now();
    const folderId = state.view === 'folder' && state.activeFolderId && state.activeFolderId !== '__unfiled__'
      ? state.activeFolderId
      : '';
    const note = {
      id: uid(),
      title,
      content,
      folderId,
      tags: normalizeTags([...state.selectedTags, ...extraTags]),
      isPinned: state.view === 'pinned',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    state.notes.unshift(note);
    if (state.view === 'archived' || state.view === 'trashed') state.view = 'all';
    state.selectedNoteId = note.id;
    state.mobileShowEditor = true;
    state.editorMode = isMobile() ? 'write' : state.editorMode;
    scheduleSave();
    renderAll();
    if (el.writeWrap && !el.writeWrap.classList.contains('hidden')) {
      setTimeout(() => el.noteTitle.focus(), 50);
    }
  }

  function openWikiLink(noteId, missingTitle) {
    if (noteId) {
      const target = state.notes.find((n) => n.id === noteId);
      if (target) {
        if (target.status !== 'active') state.view = target.status;
        state.selectedNoteId = target.id;
        state.mobileShowEditor = true;
        renderAll();
        toast(`Opened "${target.title}"`);
        return;
      }
    }
    if (missingTitle) {
      createNote(missingTitle, `# ${missingTitle}\n\n`);
      toast(`Created "${missingTitle}"`);
    }
  }

  /* --- Formatting helpers (OneNote-style) --- */
  function wrapSelection(prefix, suffix, placeholder) {
    const ta = el.editor;
    if (!ta) return;
    if (state.editorMode === 'preview') {
      state.editorMode = 'write';
      applyEditorMode();
    }
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const val = ta.value;
    const sel = val.slice(start, end);
    let next;
    let ns;
    let ne;

    if (sel) {
      const before = val.slice(Math.max(0, start - prefix.length), start);
      const after = val.slice(end, end + suffix.length);
      if (before === prefix && after === suffix) {
        next = val.slice(0, start - prefix.length) + sel + val.slice(end + suffix.length);
        ns = start - prefix.length;
        ne = ns + sel.length;
      } else {
        next = val.slice(0, start) + prefix + sel + suffix + val.slice(end);
        ns = start + prefix.length;
        ne = ns + sel.length;
      }
    } else {
      const body = placeholder || 'text';
      next = val.slice(0, start) + prefix + body + suffix + val.slice(end);
      ns = start + prefix.length;
      ne = ns + body.length;
    }
    ta.value = next;
    ta.focus();
    ta.setSelectionRange(ns, ne);
    handleEditorInput();
  }

  function prefixLines(prefix, numbered = false) {
    const ta = el.editor;
    if (!ta) return;
    if (state.editorMode === 'preview') {
      state.editorMode = 'write';
      applyEditorMode();
    }
    const val = ta.value;
    const start = val.lastIndexOf('\n', ta.selectionStart - 1) + 1;
    let end = val.indexOf('\n', ta.selectionEnd);
    if (end === -1) end = val.length;
    const lines = val.slice(start, end).split('\n');
    const updated = lines.map((line, i) => {
      const pfx = numbered ? `${i + 1}. ` : prefix;
      return line.startsWith(pfx) ? line.slice(pfx.length) : pfx + line;
    }).join('\n');
    ta.value = val.slice(0, start) + updated + val.slice(end);
    ta.focus();
    ta.setSelectionRange(start, start + updated.length);
    handleEditorInput();
  }

  function insertText(text, rangeStart, rangeEnd) {
    const ta = el.editor;
    if (!ta) return;
    if (state.editorMode === 'preview') {
      state.editorMode = 'write';
      applyEditorMode();
    }
    const start = typeof rangeStart === 'number' ? rangeStart : ta.selectionStart;
    const end = typeof rangeEnd === 'number' ? rangeEnd : ta.selectionEnd;
    ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
    ta.focus();
    const pos = start + text.length;
    ta.setSelectionRange(pos, pos);
    handleEditorInput();
  }

  function handleEditorInput() {
    const note = currentNote();
    if (!note) return;
    note.content = el.editor.value;
    note.updatedAt = Date.now();
    renderPreview(note.content);
    if (state.linksOpen) renderLinksPanel();
    scheduleSave();
  }

  /* --- Modals --- */
  function closeModal() { el.modalRoot.innerHTML = ''; }

  function showModal(buildFn) {
    closeModal();
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.onclick = (e) => { if (e.target === overlay) closeModal(); };
    const card = document.createElement('div');
    card.className = 'modal-card';
    buildFn(card, closeModal);
    overlay.appendChild(card);
    el.modalRoot.appendChild(overlay);
  }

  function openLinkModal() {
    const ta = el.editor;
    const start = ta.selectionStart || 0;
    const end = ta.selectionEnd || 0;
    const selectedText = ta.value.slice(start, end).trim();

    showModal((card, close) => {
      let tab = 'web';
      card.innerHTML = `<h3>Insert Link</h3>`;
      const tabs = document.createElement('div');
      tabs.className = 'modal-tabs';
      const bWeb = document.createElement('button');
      bWeb.textContent = 'Web URL';
      const bNote = document.createElement('button');
      bNote.textContent = 'Link to Note';
      tabs.append(bWeb, bNote);
      card.appendChild(tabs);

      const webPane = document.createElement('div');
      webPane.style.cssText = 'display:flex;flex-direction:column;gap:10px;';
      webPane.innerHTML =
        `<div><label class="field-label">Website URL</label><input class="field-input" id="m-url" placeholder="https://example.com or www.google.com" /></div>` +
        `<div><label class="field-label">Link text (optional)</label><input class="field-input" id="m-lbl" /></div>` +
        `<p>Tip: You can also paste any URL directly over selected text while writing.</p>`;

      const notePane = document.createElement('div');
      notePane.style.cssText = 'display:flex;flex-direction:column;gap:10px;';
      const opts = state.notes
        .filter((n) => n.status !== 'trashed')
        .map((n) => `<option value="${window.FolioMarkdown.escHtml(n.id)}">${window.FolioMarkdown.escHtml(n.title)}</option>`)
        .join('');
      notePane.innerHTML =
        `<div><label class="field-label">Choose a note</label><select class="field-select" id="m-note-id">${opts}</select></div>` +
        `<div><label class="field-label">Custom label (optional)</label><input class="field-input" id="m-alias" placeholder="Defaults to note title" /></div>` +
        `<p>Creates a clickable [[Note]] chip that jumps straight to that note.</p>`;

      card.append(webPane, notePane);
      const actions = document.createElement('div');
      actions.className = 'modal-actions';
      const cancel = document.createElement('button');
      cancel.className = 'outline-btn';
      cancel.textContent = 'Cancel';
      cancel.onclick = close;
      const ok = document.createElement('button');
      ok.className = 'primary-btn';
      ok.textContent = 'Insert';
      actions.append(cancel, ok);
      card.appendChild(actions);

      const urlIn = webPane.querySelector('#m-url');
      const lblIn = webPane.querySelector('#m-lbl');
      const noteSel = notePane.querySelector('#m-note-id');
      const aliasIn = notePane.querySelector('#m-alias');
      lblIn.value = selectedText;
      aliasIn.value = selectedText;

      const syncTab = () => {
        bWeb.classList.toggle('active', tab === 'web');
        bNote.classList.toggle('active', tab === 'note');
        webPane.classList.toggle('hidden', tab !== 'web');
        notePane.classList.toggle('hidden', tab !== 'note');
      };
      bWeb.onclick = () => { tab = 'web'; syncTab(); urlIn.focus(); };
      bNote.onclick = () => { tab = 'note'; syncTab(); };
      syncTab();
      setTimeout(() => urlIn.focus(), 40);

      ok.onclick = () => {
        if (tab === 'web') {
          const href = window.FolioMarkdown.normalizeUrl(urlIn.value);
          if (!href) return toast('Enter a valid URL');
          const lbl = lblIn.value.trim() || href;
          close();
          insertText(`[${lbl}](${href})`, start, end);
        } else {
          const target = state.notes.find((n) => n.id === noteSel.value);
          if (!target) return toast('Select a note');
          const alias = aliasIn.value.trim();
          const md = alias && alias !== target.title ? `[[${target.title}|${alias}]]` : `[[${target.title}]]`;
          close();
          insertText(md, start, end);
        }
      };
      urlIn.onkeydown = (e) => { if (e.key === 'Enter') ok.click(); };
      lblIn.onkeydown = (e) => { if (e.key === 'Enter') ok.click(); };
    });
  }

  function openTableModal() {
    showModal((card, close) => {
      card.innerHTML = '<h3>Insert Table</h3>';
      const grid = document.createElement('div');
      grid.className = 'table-grid';
      for (const [r, c] of [[2, 2], [3, 3], [3, 4], [4, 4]]) {
        const b = document.createElement('button');
        b.className = 'outline-btn';
        b.style.justifyContent = 'center';
        b.textContent = `${r} × ${c}`;
        b.onclick = () => {
          close();
          const head = '| ' + Array.from({ length: c }, (_, i) => `Col ${i + 1}`).join(' | ') + ' |';
          const sep = '| ' + Array.from({ length: c }, () => ':---').join(' | ') + ' |';
          const rows = Array.from({ length: r - 1 }, () => '| ' + Array.from({ length: c }, () => ' ').join(' | ') + ' |');
          insertText('\n' + [head, sep, ...rows].join('\n') + '\n');
        };
        grid.appendChild(b);
      }
      card.appendChild(grid);
      const actions = document.createElement('div');
      actions.className = 'modal-actions';
      const cancel = document.createElement('button');
      cancel.className = 'outline-btn';
      cancel.textContent = 'Cancel';
      cancel.onclick = close;
      actions.appendChild(cancel);
      card.appendChild(actions);
    });
  }

  function openTemplatesModal() {
    showModal((card, close) => {
      card.innerHTML = '<h3>New Note from Template</h3>';
      const grid = document.createElement('div');
      grid.className = 'template-grid';
      for (const tpl of window.FolioMarkdown.TEMPLATES) {
        const b = document.createElement('button');
        b.className = 'outline-btn';
        b.style.justifyContent = 'center';
        b.textContent = tpl.label;
        b.onclick = () => {
          close();
          const { title, content } = window.FolioMarkdown.formatTemplate(tpl);
          createNote(title, content, [tpl.id]);
          toast(`Created ${tpl.label}`);
        };
        grid.appendChild(b);
      }
      card.appendChild(grid);
      const actions = document.createElement('div');
      actions.className = 'modal-actions';
      const cancel = document.createElement('button');
      cancel.className = 'outline-btn';
      cancel.textContent = 'Cancel';
      cancel.onclick = close;
      actions.appendChild(cancel);
      card.appendChild(actions);
    });
  }

  function openFolderModal(parentId = '', renameFolder = null) {
    showModal((card, close) => {
      card.innerHTML = `<h3>${renameFolder ? 'Rename Folder' : parentId ? 'New Subfolder' : 'New Folder'}</h3>`;
      const inp = document.createElement('input');
      inp.className = 'field-input';
      inp.placeholder = 'Folder name…';
      inp.maxLength = 80;
      inp.value = renameFolder ? renameFolder.name : '';
      card.appendChild(inp);

      const actions = document.createElement('div');
      actions.className = 'modal-actions';
      const cancel = document.createElement('button');
      cancel.className = 'outline-btn';
      cancel.textContent = 'Cancel';
      cancel.onclick = close;
      const ok = document.createElement('button');
      ok.className = 'primary-btn';
      ok.textContent = renameFolder ? 'Save' : 'Create';
      actions.append(cancel, ok);
      card.appendChild(actions);

      setTimeout(() => inp.focus(), 40);
      ok.onclick = () => {
        const name = inp.value.trim();
        if (!name) return toast('Enter a folder name');
        if (renameFolder) {
          renameFolder.name = name;
          renameFolder.updatedAt = Date.now();
        } else {
          const nf = { id: uid(), name, parentId: parentId || '', createdAt: Date.now(), updatedAt: Date.now() };
          state.folders.push(nf);
          if (parentId) state.expandedFolders.add(parentId);
          state.expandedFolders.add(nf.id);
          state.view = 'folder';
          state.activeFolderId = nf.id;
        }
        close();
        scheduleSave();
        renderAll();
      };
      inp.onkeydown = (e) => { if (e.key === 'Enter') ok.click(); };
    });
  }

  function openFolderMenuModal(folder) {
    showModal((card, close) => {
      card.innerHTML = `<h3>📁 ${window.FolioMarkdown.escHtml(folder.name)}</h3>`;
      const subBtn = document.createElement('button');
      subBtn.className = 'outline-btn';
      subBtn.textContent = '+ Add subfolder';
      subBtn.onclick = () => openFolderModal(folder.id);
      const renBtn = document.createElement('button');
      renBtn.className = 'outline-btn';
      renBtn.textContent = 'Rename folder';
      renBtn.onclick = () => openFolderModal('', folder);
      const delBtn = document.createElement('button');
      delBtn.className = 'danger-btn';
      delBtn.textContent = 'Delete folder (keep notes in Unfiled)';
      delBtn.onclick = () => {
        const desc = folderDescendants(folder.id);
        state.folders = state.folders.filter((f) => !desc.has(f.id));
        for (const n of state.notes) {
          if (desc.has(n.folderId)) n.folderId = '';
        }
        if (desc.has(state.activeFolderId)) {
          state.view = 'all';
          state.activeFolderId = '';
        }
        close();
        scheduleSave();
        renderAll();
        toast('Folder deleted');
      };
      const cancel = document.createElement('button');
      cancel.className = 'outline-btn';
      cancel.textContent = 'Close';
      cancel.onclick = close;
      card.append(subBtn, renBtn, delBtn, cancel);
    });
  }

  function openBackupModal() {
    showModal((card, close) => {
      card.innerHTML =
        `<h3>Backup & Import</h3>` +
        `<p>Your notes are stored privately on this device. Export a backup anytime or import Markdown files.</p>`;

      const bZip = document.createElement('button');
      bZip.className = 'primary-btn';
      bZip.style.justifyContent = 'center';
      bZip.textContent = 'Export all notes as .zip';
      bZip.onclick = () => { close(); exportAllZip(); };

      const bJson = document.createElement('button');
      bJson.className = 'outline-btn';
      bJson.style.justifyContent = 'center';
      bJson.textContent = 'Export full backup (.json)';
      bJson.onclick = () => { close(); exportJsonBackup(); };

      const bImpMd = document.createElement('button');
      bImpMd.className = 'outline-btn';
      bImpMd.style.justifyContent = 'center';
      bImpMd.textContent = 'Import .md note file(s)';
      bImpMd.onclick = () => { close(); $('import-md-input').click(); };

      const bImpJson = document.createElement('button');
      bImpJson.className = 'outline-btn';
      bImpJson.style.justifyContent = 'center';
      bImpJson.textContent = 'Restore from backup (.json)';
      bImpJson.onclick = () => { close(); $('import-json-input').click(); };

      const cancel = document.createElement('button');
      cancel.className = 'outline-btn';
      cancel.style.justifyContent = 'center';
      cancel.textContent = 'Close';
      cancel.onclick = close;

      card.append(bZip, bJson, bImpMd, bImpJson, cancel);
    });
  }

  function openInstallModal() {
    showModal((card, close) => {
      const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent || '');
      card.innerHTML =
        `<h3>Install Folio App</h3>` +
        `<p>${
          isIOS
            ? 'On iPhone / iPad Safari: tap the <b>Share</b> button at the bottom, then choose <b>Add to Home Screen</b>.'
            : 'On Android Chrome: tap the <b>⋮ menu</b> in your browser and choose <b>Install app</b> or <b>Add to Home screen</b>.'
        }</p>` +
        `<p>Once installed, Folio opens full-screen and works completely offline with no sign-in.</p>`;
      const actions = document.createElement('div');
      actions.className = 'modal-actions';
      const ok = document.createElement('button');
      ok.className = 'primary-btn';
      ok.textContent = 'Got it';
      ok.onclick = close;
      actions.appendChild(ok);
      card.appendChild(actions);
    });
  }

  /* --- Export / Import --- */
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function formatMdWithFrontmatter(note) {
    const fm = ['---', `title: ${note.title}`];
    if ((note.tags || []).length) fm.push(`tags: [${note.tags.join(', ')}]`);
    const parts = folderPathParts(note.folderId);
    if (parts.length) fm.push(`folder: ${parts.join(' / ')}`);
    if (note.isPinned) fm.push('pinned: true');
    fm.push('---');
    return fm.join('\n') + '\n\n' + (note.content || '');
  }

  function exportCurrentMd() {
    const note = currentNote();
    if (!note) return;
    const blob = new Blob([formatMdWithFrontmatter(note)], { type: 'text/markdown;charset=utf-8' });
    downloadBlob(blob, safeFilename(note.title) + '.md');
    toast('Downloaded .md');
  }

  function exportAllZip() {
    const list = state.notes.filter((n) => n.status !== 'trashed');
    if (!list.length) return toast('No notes to export');
    const used = new Set();
    const files = list.map((n) => {
      const parts = folderPathParts(n.folderId).map((p) => safeFilename(p, 'folder'));
      if (n.status === 'archived') parts.unshift('Archive');
      const base = safeFilename(n.title);
      let name = parts.length ? `${parts.join('/')}/${base}.md` : `${base}.md`;
      let k = 2;
      while (used.has(name.toLowerCase())) {
        name = parts.length ? `${parts.join('/')}/${base}-${k++}.md` : `${base}-${k++}.md`;
      }
      used.add(name.toLowerCase());
      return { name, content: formatMdWithFrontmatter(n) };
    });
    const blob = window.FolioZip.createZipBlob(files);
    downloadBlob(blob, 'folio-notes-backup.zip');
    toast(`Exported ${files.length} notes`);
  }

  function exportJsonBackup() {
    const payload = JSON.stringify({ app: 'folio', version: 1, folders: state.folders, notes: state.notes }, null, 2);
    downloadBlob(new Blob([payload], { type: 'application/json' }), 'folio-backup.json');
    toast('Exported backup.json');
  }

  /* --- Theme --- */
  function setTheme(dark) {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
    const meta = document.getElementById('folio-theme-color');
    if (meta) meta.setAttribute('content', dark ? '#16181c' : '#4f46e5');
  }

  /* --- Event Wiring --- */
  function wireEvents() {
    $('btn-menu').onclick = () => { state.sidebarOpen = !state.sidebarOpen; applyResponsive(); };
    el.backdrop.onclick = () => { state.sidebarOpen = false; applyResponsive(); };
    $('btn-back').onclick = () => { state.mobileShowEditor = false; applyResponsive(); };

    $('btn-new-desktop').onclick = () => createNote();
    $('btn-new-list').onclick = () => createNote();
    $('btn-new-empty').onclick = () => createNote();
    el.fabNew.onclick = () => createNote();
    $('btn-templates-list').onclick = openTemplatesModal;
    $('btn-new-folder').onclick = () => openFolderModal('');
    $('btn-backup').onclick = openBackupModal;
    $('btn-clear-tags').onclick = () => { state.selectedTags.clear(); renderAll(); };
    $('btn-sort').onclick = () => {
      state.sortBy = state.sortBy === 'updated' ? 'title' : 'updated';
      renderNoteList();
      toast(state.sortBy === 'title' ? 'Sorted by Title' : 'Sorted by Updated');
    };

    $('btn-theme').onclick = () => setTheme(!document.documentElement.classList.contains('dark'));

    el.btnInstall.onclick = async () => {
      if (state.deferredInstallPrompt) {
        state.deferredInstallPrompt.prompt();
        const choice = await state.deferredInstallPrompt.userChoice;
        state.deferredInstallPrompt = null;
        if (choice?.outcome === 'accepted') {
          el.btnInstall.classList.add('hidden');
          toast('Folio installed!');
        }
      } else {
        openInstallModal();
      }
    };

    el.searchInput.oninput = () => {
      state.search = el.searchInput.value;
      el.searchClear.classList.toggle('hidden', !state.search);
      renderNoteList();
    };
    el.searchClear.onclick = () => {
      state.search = '';
      el.searchInput.value = '';
      el.searchClear.classList.add('hidden');
      renderNoteList();
    };

    el.noteTitle.oninput = () => {
      const note = currentNote();
      if (!note) return;
      note.title = el.noteTitle.value.slice(0, 200) || 'Untitled Note';
      note.updatedAt = Date.now();
      renderNoteList();
      scheduleSave();
    };

    el.noteFolder.onchange = () => {
      const note = currentNote();
      if (!note) return;
      note.folderId = el.noteFolder.value;
      note.updatedAt = Date.now();
      scheduleSave();
      renderSidebar();
      renderNoteList();
    };

    el.btnPin.onclick = () => {
      const note = currentNote();
      if (!note) return;
      note.isPinned = !note.isPinned;
      note.updatedAt = Date.now();
      scheduleSave();
      renderAll();
    };

    el.btnArchive.onclick = () => {
      const note = currentNote();
      if (!note) return;
      note.status = 'archived';
      note.isPinned = false;
      note.updatedAt = Date.now();
      scheduleSave();
      state.selectedNoteId = filteredNotes()[0]?.id || '';
      renderAll();
      toast('Moved to Archive');
    };

    el.btnTrash.onclick = () => {
      const note = currentNote();
      if (!note) return;
      note.status = 'trashed';
      note.isPinned = false;
      note.updatedAt = Date.now();
      scheduleSave();
      state.selectedNoteId = filteredNotes()[0]?.id || '';
      renderAll();
      toast('Moved to Trash');
    };

    el.btnRestore.onclick = () => {
      const note = currentNote();
      if (!note) return;
      note.status = 'active';
      note.updatedAt = Date.now();
      scheduleSave();
      state.selectedNoteId = filteredNotes()[0]?.id || '';
      renderAll();
      toast('Note restored');
    };

    el.btnDeleteForever.onclick = () => {
      const note = currentNote();
      if (!note) return;
      showModal((card, close) => {
        card.innerHTML = `<h3>Delete permanently?</h3><p>"${window.FolioMarkdown.escHtml(note.title)}" cannot be recovered.</p>`;
        const actions = document.createElement('div');
        actions.className = 'modal-actions';
        const cancel = document.createElement('button');
        cancel.className = 'outline-btn';
        cancel.textContent = 'Cancel';
        cancel.onclick = close;
        const del = document.createElement('button');
        del.className = 'danger-btn';
        del.textContent = 'Delete Forever';
        del.onclick = () => {
          state.notes = state.notes.filter((n) => n.id !== note.id);
          state.selectedNoteId = filteredNotes()[0]?.id || '';
          close();
          scheduleSave();
          renderAll();
          toast('Deleted permanently');
        };
        actions.append(cancel, del);
        card.appendChild(actions);
      });
    };

    el.btnExportMd.onclick = exportCurrentMd;

    document.querySelectorAll('.mode-switch button').forEach((b) => {
      b.onclick = () => {
        state.editorMode = b.dataset.mode;
        applyEditorMode();
        if (state.editorMode !== 'preview') el.editor.focus();
      };
    });

    el.editor.addEventListener('input', handleEditorInput);

    // Smart paste URL over selected text -> [text](url)
    el.editor.addEventListener('paste', (e) => {
      const clip = (e.clipboardData?.getData('text/plain') || '').trim();
      const isUrl = /^(https?:\/\/\S+|www\.[a-zA-Z0-9-]+\.[a-zA-Z]{2,}\S*)$/i.test(clip);
      if (!isUrl) return;
      const start = el.editor.selectionStart;
      const end = el.editor.selectionEnd;
      if (start === end) return;
      const sel = el.editor.value.slice(start, end).trim();
      if (!sel || sel.includes('\n')) return;
      e.preventDefault();
      const href = window.FolioMarkdown.normalizeUrl(clip);
      insertText(`[${sel}](${href})`, start, end);
      toast('Linked URL');
    });

    // Keyboard shortcuts (Ctrl/Cmd + B / I / K / S)
    el.editor.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'b') { e.preventDefault(); wrapSelection('**', '**', 'bold'); }
      else if (k === 'i') { e.preventDefault(); wrapSelection('*', '*', 'italic'); }
      else if (k === 'k') { e.preventDefault(); openLinkModal(); }
      else if (k === 's') { e.preventDefault(); saveNow(true); }
    });

    // Formatting toolbar
    $('format-bar').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-fmt]');
      if (!btn) return;
      const cmd = btn.dataset.fmt;
      if (cmd === 'bold') wrapSelection('**', '**', 'bold text');
      else if (cmd === 'italic') wrapSelection('*', '*', 'italic text');
      else if (cmd === 'underline') wrapSelection('<u>', '</u>', 'underlined');
      else if (cmd === 'strike') wrapSelection('~~', '~~', 'strikethrough');
      else if (cmd === 'highlight') wrapSelection('<mark>', '</mark>', 'highlighted');
      else if (cmd === 'h1') prefixLines('# ');
      else if (cmd === 'h2') prefixLines('## ');
      else if (cmd === 'h3') prefixLines('### ');
      else if (cmd === 'ul') prefixLines('- ');
      else if (cmd === 'ol') prefixLines('', true);
      else if (cmd === 'task') prefixLines('- [ ] ');
      else if (cmd === 'link') openLinkModal();
      else if (cmd === 'table') openTableModal();
      else if (cmd === 'callout') insertText('\n> **Note:** <mark>Important detail here.</mark>\n');
      else if (cmd === 'code') wrapSelection('`', '`', 'code');
      else if (cmd === 'codeblock') insertText('\n```\ncode here\n```\n');
      else if (cmd === 'hr') insertText('\n---\n');
      else if (cmd === 'date') {
        const d = new Date();
        insertText(d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) + ' · ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }));
      } else if (cmd === 'templates') openTemplatesModal();
    });

    el.btnLinksToggle.onclick = () => {
      state.linksOpen = !state.linksOpen;
      renderLinksPanel();
    };

    // Interactive preview clicks: wiki-links & checkboxes
    el.preview.addEventListener('click', (e) => {
      const wiki = e.target.closest('.folio-wiki-link');
      if (wiki) {
        e.preventDefault();
        openWikiLink(wiki.dataset.noteId || '', wiki.dataset.missingTitle || '');
        return;
      }
      const cb = e.target.closest('.folio-task-checkbox');
      if (cb) {
        const note = currentNote();
        if (!note) return;
        const idx = parseInt(cb.dataset.taskIndex || '-1', 10);
        if (idx < 0) return;
        note.content = window.FolioMarkdown.toggleTask(note.content, idx, Boolean(cb.checked));
        note.updatedAt = Date.now();
        el.editor.value = note.content;
        renderPreview(note.content);
        scheduleSave();
      }
    });

    // Import Markdown files
    $('import-md-input').onchange = async (e) => {
      const files = [...(e.target.files || [])];
      if (!files.length) return;
      for (const file of files) {
        const text = await file.text();
        const title = file.name.replace(/\.(md|markdown|txt)$/i, '');
        createNote(title, text);
      }
      e.target.value = '';
      toast(`Imported ${files.length} note(s)`);
    };

    // Restore JSON backup
    $('import-json-input').onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (!Array.isArray(parsed.notes) || !Array.isArray(parsed.folders)) {
          return toast('Invalid backup file');
        }
        state.folders = parsed.folders;
        state.notes = parsed.notes;
        state.expandedFolders = new Set(state.folders.map((f) => f.id));
        state.selectedNoteId = state.notes[0]?.id || '';
        await saveNow(false);
        renderAll();
        toast(`Restored ${state.notes.length} notes`);
      } catch (_err) {
        toast('Could not read backup file');
      }
      e.target.value = '';
    };

    // PWA install lifecycle
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      el.btnInstall.classList.remove('hidden');
    });
    window.addEventListener('appinstalled', () => {
      state.deferredInstallPrompt = null;
      el.btnInstall.classList.add('hidden');
    });
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (standalone) el.btnInstall.classList.add('hidden');
  }

  /* --- Boot --- */
  async function boot() {
    const savedTheme = localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    setTheme(savedTheme ? savedTheme === 'dark' : prefersDark);

    const data = await loadData();
    state.folders = data.folders;
    state.notes = data.notes;
    state.expandedFolders = new Set(data.folders.map((f) => f.id));
    state.selectedNoteId = filteredNotes()[0]?.id || data.notes[0]?.id || '';

    wireEvents();
    renderAll();

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
      });
    }
  }

  boot();
})();
