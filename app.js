/* ===========================================
   LiteNote - Main Application Logic
   =========================================== */

(function () {
  'use strict';

  // ---- Storage ----
  const STORAGE_KEY = 'litenote_notes';

  function loadNotes() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch {
      return [];
    }
  }

  function saveNotes(notes) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
  }

  function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function formatDate(ts) {
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  // ---- State ----
  let notes = loadNotes();
  let activeNoteId = null;
  let saveTimeout = null;

  // ---- DOM Elements ----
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

  // ---- Sidebar Toggle ----
  $('#toggleSidebar').addEventListener('click', () => {
    sidebar.classList.toggle('collapsed');
  });

  // ---- Render Note List ----
  function renderNoteList(filter = '') {
    const lowerFilter = filter.toLowerCase();
    const filtered = notes.filter((n) => {
      if (!lowerFilter) return true;
      return (
        (n.title || '').toLowerCase().includes(lowerFilter) ||
        (n.textContent || '').toLowerCase().includes(lowerFilter)
      );
    });

    // Sort by updatedAt desc
    filtered.sort((a, b) => b.updatedAt - a.updatedAt);

    noteList.innerHTML = '';
    filtered.forEach((note) => {
      const el = document.createElement('div');
      el.className = 'note-item' + (note.id === activeNoteId ? ' active' : '');
      el.dataset.id = note.id;
      el.innerHTML = `
        <div class="note-item-icon">${note.icon || '📄'}</div>
        <div class="note-item-content">
          <div class="note-item-title">${escapeHtml(note.title || '无标题')}</div>
          <div class="note-item-date">${formatDate(note.updatedAt)}</div>
        </div>
      `;
      el.addEventListener('click', () => openNote(note.id));
      noteList.appendChild(el);
    });
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ---- Create Note ----
  function createNote() {
    const note = {
      id: generateId(),
      title: '',
      content: '',
      textContent: '',
      icon: '📄',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    notes.unshift(note);
    saveNotes(notes);
    openNote(note.id);
    renderNoteList(searchInput.value);
    noteTitle.focus();
  }

  $('#newNoteBtn').addEventListener('click', createNote);

  // ---- Open Note ----
  function openNote(id) {
    const note = notes.find((n) => n.id === id);
    if (!note) return;

    activeNoteId = id;
    emptyState.style.display = 'none';
    editorContainer.style.display = 'flex';

    noteTitle.value = note.title || '';
    noteDate.textContent = formatDate(note.updatedAt);
    editorBody.innerHTML = note.content || '';

    // Re-bind image delete buttons
    editorBody.querySelectorAll('.image-delete').forEach((btn) => {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        this.closest('.image-block').remove();
        scheduleSave();
      });
    });

    renderNoteList(searchInput.value);
  }

  // ---- Save Note ----
  function scheduleSave() {
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(saveCurrentNote, 300);
  }

  function saveCurrentNote() {
    if (!activeNoteId) return;
    const note = notes.find((n) => n.id === activeNoteId);
    if (!note) return;

    note.title = noteTitle.value.trim();
    note.content = editorBody.innerHTML;
    note.textContent = editorBody.textContent;
    note.updatedAt = Date.now();
    saveNotes(notes);
    noteDate.textContent = formatDate(note.updatedAt);
    renderNoteList(searchInput.value);
  }

  noteTitle.addEventListener('input', scheduleSave);
  editorBody.addEventListener('input', scheduleSave);

  // ---- Delete Note ----
  $('#deleteNoteBtn').addEventListener('click', () => {
    if (!activeNoteId) return;
    if (!confirm('确定要删除这个笔记吗？')) return;

    notes = notes.filter((n) => n.id !== activeNoteId);
    saveNotes(notes);
    activeNoteId = null;
    emptyState.style.display = '';
    editorContainer.style.display = 'none';
    renderNoteList(searchInput.value);
  });

  // ---- Search ----
  searchInput.addEventListener('input', () => {
    renderNoteList(searchInput.value);
  });

  // ---- Toolbar Commands ----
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

  // ---- Image Upload ----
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
      // Add empty line after image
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

  // ---- Link Insert ----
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

    // Create a bookmark-style card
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

  // ---- Voice Recording ----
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
    if (!SpeechRecognition) {
      return null;
    }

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
      if (final) {
        voiceInsertBtn.style.display = '';
      }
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
        // Auto-restart if still recording
        try {
          rec.start();
        } catch {
          stopRecording();
        }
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
    } catch (e) {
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
      try {
        recognition.stop();
      } catch {
        // ignore
      }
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
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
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

  // ---- Slash Command Menu ----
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

    // Handle Tab for indent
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
      const offset = range.startOffset;

      // Check if the last character typed created a "/" at the beginning of a block
      if (text === '/' || (text.endsWith('/') && (text.length === 1 || text.charAt(text.length - 2) === '\n'))) {
        showSlashMenu(range);
        return;
      }
    }

    if (slashActive) {
      hideSlashMenu();
    }
  });

  function showSlashMenu(range) {
    slashActive = true;
    slashRange = range.cloneRange();
    slashSelectedIndex = 0;
    updateSlashSelection();

    // Position the menu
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

    // Remove the "/" character
    if (slashRange) {
      const sel = window.getSelection();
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
      case 'h1':
        document.execCommand('formatBlock', false, 'H1');
        break;
      case 'h2':
        document.execCommand('formatBlock', false, 'H2');
        break;
      case 'h3':
        document.execCommand('formatBlock', false, 'H3');
        break;
      case 'ul':
        document.execCommand('insertUnorderedList', false, null);
        break;
      case 'ol':
        document.execCommand('insertOrderedList', false, null);
        break;
      case 'quote':
        document.execCommand('formatBlock', false, 'BLOCKQUOTE');
        break;
      case 'code':
        document.execCommand('formatBlock', false, 'PRE');
        break;
      case 'image':
        imageInput.click();
        break;
      case 'link':
        linkUrlInput.value = '';
        linkTextInput.value = '';
        linkModal.style.display = 'flex';
        linkUrlInput.focus();
        break;
      case 'voice':
        $('#addVoiceBtn').click();
        break;
      case 'divider':
        document.execCommand('insertHorizontalRule', false, null);
        break;
    }
    scheduleSave();
  }

  // ---- Helper: Insert node at cursor ----
  function insertNodeAtCursor(node) {
    const sel = window.getSelection();
    if (sel.rangeCount) {
      const range = sel.getRangeAt(0);
      range.collapse(false);
      range.insertNode(node);
      // Move cursor after node
      range.setStartAfter(node);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      editorBody.appendChild(node);
    }
  }

  // ---- Keyboard Shortcuts ----
  document.addEventListener('keydown', (e) => {
    // Ctrl/Cmd + N: new note
    if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
      e.preventDefault();
      createNote();
    }

    // Ctrl/Cmd + S: force save
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      saveCurrentNote();
    }

    // Ctrl/Cmd + /: toggle sidebar
    if ((e.ctrlKey || e.metaKey) && e.key === '/') {
      e.preventDefault();
      sidebar.classList.toggle('collapsed');
    }

    // Ctrl/Cmd + K: search focus
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
  });

  // ---- Close modals on overlay click ----
  [linkModal, voiceModal].forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        if (modal === voiceModal) stopRecording();
        modal.style.display = 'none';
      }
    });
  });

  // ---- Title Enter key ----
  noteTitle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      editorBody.focus();
    }
  });

  // ---- Init ----
  renderNoteList();

  // Show empty state or open last note
  if (notes.length > 0) {
    // Don't auto-open - let user choose
  }
})();
