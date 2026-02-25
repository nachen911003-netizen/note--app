/* ===========================================
   LiteNote - Main Application Logic
   With Firebase Cloud Sync Support
   =========================================== */

(function () {
  'use strict';

  // ==========================================
  // Configuration
  // ==========================================
  const STORAGE_KEY = 'litenote_notes';
  const CONFIG_KEY = 'litenote_firebase_config';
  const SAVE_DEBOUNCE = 300;

  // ==========================================
  // Firebase Module
  // ==========================================
  let db = null;
  let auth = null;
  let currentUser = null;
  let unsubscribeSnapshot = null;
  let firebaseReady = false;
  let isSyncing = false;

  function getStoredConfig() {
    try {
      return JSON.parse(localStorage.getItem(CONFIG_KEY));
    } catch { return null; }
  }

  function saveConfig(config) {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  }

  function clearConfig() {
    localStorage.removeItem(CONFIG_KEY);
  }

  function initFirebase() {
    const config = getStoredConfig();
    if (!config || !config.apiKey || typeof firebase === 'undefined') return false;

    try {
      if (!firebase.apps.length) {
        firebase.initializeApp(config);
      }
      auth = firebase.auth();
      db = firebase.firestore();
      firebaseReady = true;

      auth.onAuthStateChanged(handleAuthStateChange);
      return true;
    } catch (e) {
      console.error('Firebase init error:', e);
      return false;
    }
  }

  // ---- Firestore CRUD ----
  function getUserNotesRef() {
    if (!db || !currentUser) return null;
    return db.collection('users').doc(currentUser.uid).collection('notes');
  }

  async function loadNotesFromCloud() {
    const ref = getUserNotesRef();
    if (!ref) return null;

    try {
      const snapshot = await ref.orderBy('updatedAt', 'desc').get();
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (e) {
      console.error('Load cloud notes error:', e);
      return null;
    }
  }

  async function saveNoteToCloud(note) {
    const ref = getUserNotesRef();
    if (!ref) return;

    try {
      // Firestore has 1MB doc limit; skip if content is too large
      const contentSize = new Blob([JSON.stringify(note)]).size;
      if (contentSize > 900000) {
        console.warn('Note too large for cloud sync, saving locally only');
        return;
      }
      await ref.doc(note.id).set(note, { merge: true });
    } catch (e) {
      console.error('Save to cloud error:', e);
    }
  }

  async function deleteNoteFromCloud(noteId) {
    const ref = getUserNotesRef();
    if (!ref) return;

    try {
      await ref.doc(noteId).delete();
    } catch (e) {
      console.error('Delete from cloud error:', e);
    }
  }

  // ---- Sync Logic ----
  async function syncNotes() {
    if (!currentUser || !db || isSyncing) return;

    isSyncing = true;
    updateSyncStatus('syncing');

    try {
      const cloudNotes = await loadNotesFromCloud();
      if (!cloudNotes) {
        isSyncing = false;
        updateSyncStatus('error');
        return;
      }

      const localNotes = loadNotesLocal();
      const merged = mergeNotes(localNotes, cloudNotes);

      // Save merged result locally
      saveNotesLocal(merged);

      // Push any local-only or newer-local notes to cloud
      const cloudIds = new Set(cloudNotes.map(n => n.id));
      for (const note of merged) {
        const cloudNote = cloudNotes.find(c => c.id === note.id);
        if (!cloudNote || note.updatedAt > cloudNote.updatedAt) {
          await saveNoteToCloud(note);
        }
      }

      notes = merged;
      renderNoteList(searchInput.value);

      // Refresh editor if current note was updated
      if (activeNoteId) {
        const updated = notes.find(n => n.id === activeNoteId);
        if (updated) {
          noteTitle.value = updated.title || '';
          noteDate.textContent = formatDate(updated.updatedAt);
          // Only update content if it actually changed
          if (editorBody.innerHTML !== updated.content) {
            editorBody.innerHTML = updated.content || '';
            rebindImageDeleteButtons();
          }
        }
      }

      updateSyncStatus('synced');
    } catch (e) {
      console.error('Sync error:', e);
      updateSyncStatus('error');
    }

    isSyncing = false;
  }

  function mergeNotes(localNotes, cloudNotes) {
    const map = new Map();

    // Add all cloud notes
    for (const note of cloudNotes) {
      map.set(note.id, note);
    }

    // Merge local notes
    for (const note of localNotes) {
      const existing = map.get(note.id);
      if (!existing) {
        // Local-only note: add it
        map.set(note.id, note);
      } else if (note.updatedAt > existing.updatedAt) {
        // Local is newer: use local
        map.set(note.id, note);
      }
      // Otherwise cloud version is newer or same: keep cloud
    }

    const result = Array.from(map.values());
    result.sort((a, b) => b.updatedAt - a.updatedAt);
    return result;
  }

  function startRealtimeSync() {
    stopRealtimeSync();

    const ref = getUserNotesRef();
    if (!ref) return;

    unsubscribeSnapshot = ref.onSnapshot((snapshot) => {
      if (isSyncing) return;

      const cloudNotes = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      const localNotes = loadNotesLocal();
      const merged = mergeNotes(localNotes, cloudNotes);

      saveNotesLocal(merged);
      notes = merged;
      renderNoteList(searchInput.value);

      // Refresh editor if viewing a note that was updated from another device
      if (activeNoteId) {
        const updated = notes.find(n => n.id === activeNoteId);
        if (updated && editorBody.innerHTML !== updated.content) {
          editorBody.innerHTML = updated.content || '';
          noteTitle.value = updated.title || '';
          noteDate.textContent = formatDate(updated.updatedAt);
          rebindImageDeleteButtons();
        }
      }

      updateSyncStatus('synced');
    }, (error) => {
      console.error('Realtime sync error:', error);
      updateSyncStatus('error');
    });
  }

  function stopRealtimeSync() {
    if (unsubscribeSnapshot) {
      unsubscribeSnapshot();
      unsubscribeSnapshot = null;
    }
  }

  // ---- Auth ----
  async function loginUser(email, password) {
    if (!auth) throw new Error('云同步未配置');
    return auth.signInWithEmailAndPassword(email, password);
  }

  async function registerUser(email, password) {
    if (!auth) throw new Error('云同步未配置');
    return auth.createUserWithEmailAndPassword(email, password);
  }

  async function logoutUser() {
    if (!auth) return;
    stopRealtimeSync();
    await auth.signOut();
  }

  function handleAuthStateChange(user) {
    currentUser = user;
    updateAuthUI();

    if (user) {
      syncNotes().then(() => {
        startRealtimeSync();
      });
    } else {
      stopRealtimeSync();
      updateSyncStatus('offline');
    }
  }

  // ==========================================
  // Local Storage
  // ==========================================
  function loadNotesLocal() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch {
      return [];
    }
  }

  function saveNotesLocal(notesData) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notesData));
  }

  // ==========================================
  // Utility
  // ==========================================
  function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function formatDate(ts) {
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function showToast(message, type) {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = 'toast toast-' + (type || 'info');
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('toast-hide');
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }

  // ==========================================
  // State
  // ==========================================
  let notes = loadNotesLocal();
  let activeNoteId = null;
  let saveTimeout = null;

  // ==========================================
  // DOM Elements
  // ==========================================
  const $ = (sel) => document.querySelector(sel);
  const sidebar = $('#sidebar');
  const noteList = $('#noteList');
  const emptyState = $('#emptyState');
  const editorContainer = $('#editorContainer');
  const editorBody = $('#editorBody');
  const noteTitle = $('#noteTitle');
  const noteDate = $('#noteDate');
  const searchInput = $('#searchInput');
  const slashMenu = $('#slashMenu');
  const imageInput = $('#imageInput');

  // Auth elements
  const authSection = $('#authSection');
  const authGuest = $('#authGuest');
  const authUser = $('#authUser');
  const userAvatar = $('#userAvatar');
  const userEmail = $('#userEmail');
  const syncStatus = $('#syncStatus');
  const syncText = $('#syncText');

  // Auth modal
  const authModal = $('#authModal');
  const authModalTitle = $('#authModalTitle');
  const authEmailInput = $('#authEmailInput');
  const authPasswordInput = $('#authPasswordInput');
  const authError = $('#authError');
  const authSubmitBtn = $('#authSubmitBtn');
  const authSwitchBtn = $('#authSwitchBtn');

  // Settings modal
  const settingsModal = $('#settingsModal');
  const firebaseConfigInput = $('#firebaseConfigInput');
  const configStatus = $('#configStatus');

  let authMode = 'login'; // 'login' or 'register'

  // ==========================================
  // Auth UI
  // ==========================================
  function updateAuthUI() {
    if (currentUser) {
      authGuest.style.display = 'none';
      authUser.style.display = 'block';
      const email = currentUser.email || '';
      userEmail.textContent = email;
      userAvatar.textContent = email.charAt(0).toUpperCase();
    } else {
      authGuest.style.display = 'block';
      authUser.style.display = 'none';
    }

    // Show/hide login button based on Firebase config
    if (!firebaseReady) {
      $('#showLoginBtn').innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="3"></circle>
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
        </svg>
        配置云同步`;
    }
  }

  function updateSyncStatus(status) {
    const dot = syncStatus.querySelector('.sync-dot');
    dot.className = 'sync-dot';

    switch (status) {
      case 'syncing':
        dot.classList.add('syncing');
        syncText.textContent = '同步中...';
        break;
      case 'synced':
        dot.classList.add('synced');
        syncText.textContent = '已同步';
        break;
      case 'error':
        dot.classList.add('error');
        syncText.textContent = '同步失败';
        break;
      case 'offline':
        dot.classList.add('offline');
        syncText.textContent = '仅本地';
        break;
    }
  }

  // ---- Auth Modal ----
  $('#showLoginBtn').addEventListener('click', () => {
    if (!firebaseReady) {
      settingsModal.style.display = 'flex';
      const config = getStoredConfig();
      if (config) {
        firebaseConfigInput.value = JSON.stringify(config, null, 2);
      }
      return;
    }
    authMode = 'login';
    authModalTitle.textContent = '登录';
    authSubmitBtn.textContent = '登录';
    authSwitchBtn.textContent = '没有账号？注册';
    authEmailInput.value = '';
    authPasswordInput.value = '';
    authError.style.display = 'none';
    authModal.style.display = 'flex';
    authEmailInput.focus();
  });

  $('#closeAuthModal').addEventListener('click', () => {
    authModal.style.display = 'none';
  });

  authSwitchBtn.addEventListener('click', () => {
    if (authMode === 'login') {
      authMode = 'register';
      authModalTitle.textContent = '注册';
      authSubmitBtn.textContent = '注册';
      authSwitchBtn.textContent = '已有账号？登录';
    } else {
      authMode = 'login';
      authModalTitle.textContent = '登录';
      authSubmitBtn.textContent = '登录';
      authSwitchBtn.textContent = '没有账号？注册';
    }
    authError.style.display = 'none';
  });

  authSubmitBtn.addEventListener('click', handleAuthSubmit);

  authPasswordInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleAuthSubmit();
  });

  authEmailInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') authPasswordInput.focus();
  });

  async function handleAuthSubmit() {
    const email = authEmailInput.value.trim();
    const password = authPasswordInput.value;

    if (!email || !password) {
      showAuthError('请输入邮箱和密码');
      return;
    }
    if (password.length < 6) {
      showAuthError('密码至少6位');
      return;
    }

    authSubmitBtn.disabled = true;
    authSubmitBtn.textContent = '请稍候...';

    try {
      if (authMode === 'login') {
        await loginUser(email, password);
        showToast('登录成功', 'success');
      } else {
        await registerUser(email, password);
        showToast('注册成功', 'success');
      }
      authModal.style.display = 'none';
    } catch (e) {
      const msg = getAuthErrorMessage(e.code);
      showAuthError(msg);
    }

    authSubmitBtn.disabled = false;
    authSubmitBtn.textContent = authMode === 'login' ? '登录' : '注册';
  }

  function showAuthError(msg) {
    authError.textContent = msg;
    authError.style.display = 'block';
  }

  function getAuthErrorMessage(code) {
    const messages = {
      'auth/email-already-in-use': '该邮箱已被注册',
      'auth/invalid-email': '邮箱格式不正确',
      'auth/user-not-found': '用户不存在',
      'auth/wrong-password': '密码错误',
      'auth/weak-password': '密码太弱，至少6位',
      'auth/too-many-requests': '尝试次数过多，请稍后再试',
      'auth/invalid-credential': '邮箱或密码错误',
      'auth/network-request-failed': '网络连接失败',
    };
    return messages[code] || '操作失败: ' + (code || '未知错误');
  }

  $('#logoutBtn').addEventListener('click', async () => {
    try {
      await logoutUser();
      currentUser = null;
      updateAuthUI();
      showToast('已退出登录', 'info');
    } catch (e) {
      showToast('退出失败', 'error');
    }
  });

  // ---- Settings Modal ----
  $('#settingsBtn').addEventListener('click', () => {
    const config = getStoredConfig();
    if (config) {
      firebaseConfigInput.value = JSON.stringify(config, null, 2);
      configStatus.innerHTML = '<span class="config-active">已配置</span>';
    } else {
      firebaseConfigInput.value = '';
      configStatus.innerHTML = '<span class="config-inactive">未配置</span>';
    }
    settingsModal.style.display = 'flex';
  });

  $('#closeSettingsModal').addEventListener('click', () => {
    settingsModal.style.display = 'none';
  });

  $('#saveConfigBtn').addEventListener('click', () => {
    const raw = firebaseConfigInput.value.trim();
    if (!raw) {
      showToast('请粘贴 Firebase 配置', 'error');
      return;
    }

    try {
      const config = JSON.parse(raw);
      if (!config.apiKey || !config.projectId) {
        showToast('配置缺少 apiKey 或 projectId', 'error');
        return;
      }
      saveConfig(config);
      showToast('配置已保存，页面将重新加载', 'success');
      setTimeout(() => location.reload(), 1000);
    } catch {
      showToast('JSON 格式不正确', 'error');
    }
  });

  $('#clearConfigBtn').addEventListener('click', () => {
    if (!confirm('确定要清除云同步配置吗？')) return;
    clearConfig();
    showToast('配置已清除，页面将重新加载', 'info');
    setTimeout(() => location.reload(), 1000);
  });

  // Close modals on overlay click
  [authModal, settingsModal].forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.style.display = 'none';
    });
  });

  // ==========================================
  // Sidebar Toggle
  // ==========================================
  $('#toggleSidebar').addEventListener('click', () => {
    sidebar.classList.toggle('collapsed');
  });

  // ==========================================
  // Render Note List
  // ==========================================
  function renderNoteList(filter) {
    filter = filter || '';
    const lowerFilter = filter.toLowerCase();
    const filtered = notes.filter((n) => {
      if (!lowerFilter) return true;
      return (
        (n.title || '').toLowerCase().includes(lowerFilter) ||
        (n.textContent || '').toLowerCase().includes(lowerFilter)
      );
    });

    filtered.sort((a, b) => b.updatedAt - a.updatedAt);

    noteList.innerHTML = '';
    filtered.forEach((note) => {
      const el = document.createElement('div');
      el.className = 'note-item' + (note.id === activeNoteId ? ' active' : '');
      el.dataset.id = note.id;
      el.innerHTML = `
        <div class="note-item-icon">${note.icon || '\u{1F4C4}'}</div>
        <div class="note-item-content">
          <div class="note-item-title">${escapeHtml(note.title || '无标题')}</div>
          <div class="note-item-date">${formatDate(note.updatedAt)}</div>
        </div>
      `;
      el.addEventListener('click', () => openNote(note.id));
      noteList.appendChild(el);
    });
  }

  // ==========================================
  // Create Note
  // ==========================================
  function createNote() {
    const note = {
      id: generateId(),
      title: '',
      content: '',
      textContent: '',
      icon: '\u{1F4C4}',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    notes.unshift(note);
    saveNotesLocal(notes);
    if (currentUser) saveNoteToCloud(note);

    openNote(note.id);
    renderNoteList(searchInput.value);
    noteTitle.focus();
  }

  $('#newNoteBtn').addEventListener('click', createNote);

  // ==========================================
  // Open Note
  // ==========================================
  function openNote(id) {
    const note = notes.find((n) => n.id === id);
    if (!note) return;

    activeNoteId = id;
    emptyState.style.display = 'none';
    editorContainer.style.display = 'flex';

    noteTitle.value = note.title || '';
    noteDate.textContent = formatDate(note.updatedAt);
    editorBody.innerHTML = note.content || '';

    rebindImageDeleteButtons();
    renderNoteList(searchInput.value);
  }

  function rebindImageDeleteButtons() {
    editorBody.querySelectorAll('.image-delete').forEach((btn) => {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        this.closest('.image-block').remove();
        scheduleSave();
      });
    });
  }

  // ==========================================
  // Save Note
  // ==========================================
  function scheduleSave() {
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(saveCurrentNote, SAVE_DEBOUNCE);
  }

  function saveCurrentNote() {
    if (!activeNoteId) return;
    const note = notes.find((n) => n.id === activeNoteId);
    if (!note) return;

    note.title = noteTitle.value.trim();
    note.content = editorBody.innerHTML;
    note.textContent = editorBody.textContent;
    note.updatedAt = Date.now();

    saveNotesLocal(notes);
    noteDate.textContent = formatDate(note.updatedAt);
    renderNoteList(searchInput.value);

    // Sync to cloud
    if (currentUser) {
      updateSyncStatus('syncing');
      saveNoteToCloud(note).then(() => {
        updateSyncStatus('synced');
      }).catch(() => {
        updateSyncStatus('error');
      });
    }
  }

  noteTitle.addEventListener('input', scheduleSave);
  editorBody.addEventListener('input', scheduleSave);

  // ==========================================
  // Delete Note
  // ==========================================
  $('#deleteNoteBtn').addEventListener('click', () => {
    if (!activeNoteId) return;
    if (!confirm('确定要删除这个笔记吗？')) return;

    const deletedId = activeNoteId;
    notes = notes.filter((n) => n.id !== deletedId);
    saveNotesLocal(notes);

    if (currentUser) deleteNoteFromCloud(deletedId);

    activeNoteId = null;
    emptyState.style.display = '';
    editorContainer.style.display = 'none';
    renderNoteList(searchInput.value);
  });

  // ==========================================
  // Search
  // ==========================================
  searchInput.addEventListener('input', () => {
    renderNoteList(searchInput.value);
  });

  // ==========================================
  // Toolbar Commands
  // ==========================================
  document.querySelectorAll('.toolbar-btn[data-command]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cmd = btn.dataset.command;
      const val = btn.dataset.value;
      editorBody.focus();
      if (cmd === 'formatBlock') {
        document.execCommand(cmd, false, val);
      } else {
        document.execCommand(cmd, false, null);
      }
      scheduleSave();
    });
  });

  // ==========================================
  // Image Upload
  // ==========================================
  $('#addImageBtn').addEventListener('click', () => {
    imageInput.click();
  });

  imageInput.addEventListener('change', (e) => {
    const files = Array.from(e.target.files);
    files.forEach((file) => insertImage(file));
    imageInput.value = '';
  });

  function insertImage(file) {
    if (!file.type.startsWith('image/')) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'image-block';
      wrapper.contentEditable = 'false';

      const img = document.createElement('img');
      img.src = e.target.result;
      img.alt = file.name;

      const delBtn = document.createElement('button');
      delBtn.className = 'image-delete';
      delBtn.innerHTML = '&times;';
      delBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        wrapper.remove();
        scheduleSave();
      });

      wrapper.appendChild(img);
      wrapper.appendChild(delBtn);

      insertNodeAtCursor(wrapper);
      const p = document.createElement('p');
      p.innerHTML = '<br>';
      wrapper.after(p);
      scheduleSave();
    };
    reader.readAsDataURL(file);
  }

  // Drag & drop images
  editorBody.addEventListener('dragover', (e) => {
    e.preventDefault();
  });

  editorBody.addEventListener('drop', (e) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files);
    files.forEach((file) => {
      if (file.type.startsWith('image/')) {
        insertImage(file);
      }
    });
  });

  // Paste images
  editorBody.addEventListener('paste', (e) => {
    const items = Array.from(e.clipboardData.items);
    const imageItems = items.filter((item) => item.type.startsWith('image/'));
    if (imageItems.length > 0) {
      e.preventDefault();
      imageItems.forEach((item) => {
        const file = item.getAsFile();
        if (file) insertImage(file);
      });
    }
  });

  // ==========================================
  // Link Insert
  // ==========================================
  const linkModal = $('#linkModal');
  const linkUrlInput = $('#linkUrlInput');
  const linkTextInput = $('#linkTextInput');

  $('#addLinkBtn').addEventListener('click', () => {
    linkUrlInput.value = '';
    linkTextInput.value = '';
    linkModal.style.display = 'flex';
    linkUrlInput.focus();
  });

  $('#closeLinkModal').addEventListener('click', () => {
    linkModal.style.display = 'none';
  });

  $('#cancelLinkBtn').addEventListener('click', () => {
    linkModal.style.display = 'none';
  });

  $('#insertLinkBtn').addEventListener('click', insertLink);

  linkUrlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') insertLink();
  });

  linkTextInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') insertLink();
  });

  function insertLink() {
    let url = linkUrlInput.value.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;

    const text = linkTextInput.value.trim() || url;
    linkModal.style.display = 'none';

    editorBody.focus();

    const card = document.createElement('a');
    card.className = 'link-bookmark';
    card.href = url;
    card.target = '_blank';
    card.rel = 'noopener noreferrer';
    card.contentEditable = 'false';
    card.innerHTML = `
      <div class="link-bookmark-content">
        <div class="link-bookmark-title">${escapeHtml(text)}</div>
        <div class="link-bookmark-url">${escapeHtml(url)}</div>
      </div>
      <div class="link-bookmark-icon">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
          <polyline points="15 3 21 3 21 9"></polyline>
          <line x1="10" y1="14" x2="21" y2="3"></line>
        </svg>
      </div>
    `;

    insertNodeAtCursor(card);
    const p = document.createElement('p');
    p.innerHTML = '<br>';
    card.after(p);
    scheduleSave();
  }

  // ==========================================
  // Voice Recording
  // ==========================================
  const voiceModal = $('#voiceModal');
  const voiceCircle = $('#voiceCircle');
  const voiceStatus = $('#voiceStatus');
  const voiceTimer = $('#voiceTimer');
  const voiceTranscript = $('#voiceTranscript');
  const voiceStartBtn = $('#voiceStartBtn');
  const voiceInsertBtn = $('#voiceInsertBtn');

  let recognition = null;
  let isRecording = false;
  let recordingInterval = null;
  let recordingSeconds = 0;
  let transcriptText = '';

  function initSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return null;

    const rec = new SpeechRecognition();
    rec.lang = 'zh-CN';
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (event) => {
      let interim = '';
      let final = '';
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          final += result[0].transcript;
        } else {
          interim += result[0].transcript;
        }
      }
      transcriptText = final;
      voiceTranscript.textContent = final + (interim ? interim : '');
      if (final) voiceInsertBtn.style.display = '';
    };

    rec.onerror = (event) => {
      console.error('Speech recognition error:', event.error);
      if (event.error === 'not-allowed') {
        voiceStatus.textContent = '麦克风权限被拒绝';
      } else {
        voiceStatus.textContent = '识别出错: ' + event.error;
      }
      stopRecording();
    };

    rec.onend = () => {
      if (isRecording) {
        try { rec.start(); } catch { stopRecording(); }
      }
    };

    return rec;
  }

  function startRecording() {
    recognition = initSpeechRecognition();
    if (!recognition) {
      voiceStatus.textContent = '您的浏览器不支持语音识别';
      return;
    }

    transcriptText = '';
    voiceTranscript.textContent = '';
    voiceInsertBtn.style.display = 'none';
    isRecording = true;
    recordingSeconds = 0;

    voiceCircle.classList.add('recording');
    voiceStatus.textContent = '正在录音...';
    voiceStartBtn.textContent = '停止录音';
    voiceStartBtn.classList.remove('btn-primary');
    voiceStartBtn.classList.add('btn-secondary');

    voiceTimer.textContent = '00:00';
    recordingInterval = setInterval(() => {
      recordingSeconds++;
      const min = String(Math.floor(recordingSeconds / 60)).padStart(2, '0');
      const sec = String(recordingSeconds % 60).padStart(2, '0');
      voiceTimer.textContent = `${min}:${sec}`;
    }, 1000);

    try {
      recognition.start();
    } catch {
      voiceStatus.textContent = '无法启动语音识别';
      stopRecording();
    }
  }

  function stopRecording() {
    isRecording = false;
    clearInterval(recordingInterval);
    voiceCircle.classList.remove('recording');
    voiceStatus.textContent = transcriptText ? '识别完成' : '点击开始录音';
    voiceStartBtn.textContent = '开始录音';
    voiceStartBtn.classList.add('btn-primary');
    voiceStartBtn.classList.remove('btn-secondary');

    if (recognition) {
      try { recognition.stop(); } catch { /* ignore */ }
      recognition = null;
    }
  }

  $('#addVoiceBtn').addEventListener('click', () => {
    transcriptText = '';
    voiceTranscript.textContent = '';
    voiceInsertBtn.style.display = 'none';
    voiceTimer.textContent = '00:00';
    voiceStatus.textContent = '点击开始录音';
    voiceCircle.classList.remove('recording');
    voiceStartBtn.textContent = '开始录音';
    voiceStartBtn.classList.add('btn-primary');
    voiceStartBtn.classList.remove('btn-secondary');
    voiceModal.style.display = 'flex';
  });

  $('#closeVoiceModal').addEventListener('click', () => {
    stopRecording();
    voiceModal.style.display = 'none';
  });

  voiceStartBtn.addEventListener('click', () => {
    if (isRecording) stopRecording();
    else startRecording();
  });

  voiceInsertBtn.addEventListener('click', () => {
    if (!transcriptText.trim()) return;
    stopRecording();
    voiceModal.style.display = 'none';

    editorBody.focus();
    const block = document.createElement('div');
    block.className = 'voice-block';
    block.contentEditable = 'false';
    block.innerHTML = `
      <div class="voice-block-header">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path>
          <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
          <line x1="12" y1="19" x2="12" y2="23"></line>
          <line x1="8" y1="23" x2="16" y2="23"></line>
        </svg>
        语音转文字
      </div>
      <div class="voice-block-text">${escapeHtml(transcriptText.trim())}</div>
    `;
    insertNodeAtCursor(block);
    const p = document.createElement('p');
    p.innerHTML = '<br>';
    block.after(p);
    scheduleSave();
  });

  // ==========================================
  // Slash Command Menu
  // ==========================================
  let slashActive = false;
  let slashRange = null;
  let slashSelectedIndex = 0;
  const slashItems = slashMenu.querySelectorAll('.slash-menu-item');

  editorBody.addEventListener('keydown', (e) => {
    if (slashActive) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        slashSelectedIndex = (slashSelectedIndex + 1) % slashItems.length;
        updateSlashSelection();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        slashSelectedIndex = (slashSelectedIndex - 1 + slashItems.length) % slashItems.length;
        updateSlashSelection();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        executeSlashCommand(slashItems[slashSelectedIndex].dataset.type);
      } else if (e.key === 'Escape') {
        hideSlashMenu();
      }
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      document.execCommand('insertText', false, '    ');
    }
  });

  editorBody.addEventListener('input', () => {
    const sel = window.getSelection();
    if (!sel.rangeCount) return;

    const range = sel.getRangeAt(0);
    const textNode = range.startContainer;

    if (textNode.nodeType === Node.TEXT_NODE) {
      const text = textNode.textContent;
      if (text === '/' || (text.endsWith('/') && (text.length === 1 || text.charAt(text.length - 2) === '\n'))) {
        showSlashMenu(range);
        return;
      }
    }

    if (slashActive) hideSlashMenu();
  });

  function showSlashMenu(range) {
    slashActive = true;
    slashRange = range.cloneRange();
    slashSelectedIndex = 0;
    updateSlashSelection();

    const rect = range.getBoundingClientRect();
    const editorRect = editorBody.getBoundingClientRect();
    slashMenu.style.display = 'block';
    slashMenu.style.left = (rect.left - editorRect.left + editorBody.scrollLeft) + 'px';
    slashMenu.style.top = (rect.bottom - editorRect.top + editorBody.scrollTop + 4) + 'px';
  }

  function hideSlashMenu() {
    slashActive = false;
    slashMenu.style.display = 'none';
  }

  function updateSlashSelection() {
    slashItems.forEach((item, i) => {
      item.classList.toggle('active', i === slashSelectedIndex);
    });
  }

  slashItems.forEach((item) => {
    item.addEventListener('click', () => {
      executeSlashCommand(item.dataset.type);
    });
  });

  function executeSlashCommand(type) {
    hideSlashMenu();

    if (slashRange) {
      const textNode = slashRange.startContainer;
      if (textNode.nodeType === Node.TEXT_NODE) {
        const slashIndex = textNode.textContent.lastIndexOf('/');
        if (slashIndex >= 0) {
          textNode.textContent = textNode.textContent.substring(0, slashIndex) + textNode.textContent.substring(slashIndex + 1);
        }
      }
    }

    editorBody.focus();

    switch (type) {
      case 'h1': document.execCommand('formatBlock', false, 'H1'); break;
      case 'h2': document.execCommand('formatBlock', false, 'H2'); break;
      case 'h3': document.execCommand('formatBlock', false, 'H3'); break;
      case 'ul': document.execCommand('insertUnorderedList', false, null); break;
      case 'ol': document.execCommand('insertOrderedList', false, null); break;
      case 'quote': document.execCommand('formatBlock', false, 'BLOCKQUOTE'); break;
      case 'code': document.execCommand('formatBlock', false, 'PRE'); break;
      case 'image': imageInput.click(); break;
      case 'link':
        linkUrlInput.value = '';
        linkTextInput.value = '';
        linkModal.style.display = 'flex';
        linkUrlInput.focus();
        break;
      case 'voice': $('#addVoiceBtn').click(); break;
      case 'divider': document.execCommand('insertHorizontalRule', false, null); break;
    }
    scheduleSave();
  }

  // ==========================================
  // Helper: Insert node at cursor
  // ==========================================
  function insertNodeAtCursor(node) {
    const sel = window.getSelection();
    if (sel.rangeCount) {
      const range = sel.getRangeAt(0);
      range.collapse(false);
      range.insertNode(node);
      range.setStartAfter(node);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      editorBody.appendChild(node);
    }
  }

  // ==========================================
  // Keyboard Shortcuts
  // ==========================================
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
      e.preventDefault();
      createNote();
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      saveCurrentNote();
    }
    if ((e.ctrlKey || e.metaKey) && e.key === '/') {
      e.preventDefault();
      sidebar.classList.toggle('collapsed');
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
  });

  // ==========================================
  // Close modals on overlay click
  // ==========================================
  [linkModal, voiceModal].forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        if (modal === voiceModal) stopRecording();
        modal.style.display = 'none';
      }
    });
  });

  // ==========================================
  // Title Enter key
  // ==========================================
  noteTitle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      editorBody.focus();
    }
  });

  // ==========================================
  // Initialize
  // ==========================================
  initFirebase();
  updateAuthUI();
  renderNoteList();
})();
