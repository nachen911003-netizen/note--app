# CLAUDE.md — LiteNote Codebase Guide

This file provides context for AI assistants working on the LiteNote codebase.

---

## Project Overview

**LiteNote** is a Notion-inspired, lightweight note-taking single-page application (SPA) built entirely with vanilla web technologies (HTML, CSS, JavaScript). It supports offline-first local storage and optional Firebase cloud synchronization with real-time multi-device sync.

- **Live target**: GitHub Pages (or any static file host)
- **Language**: Chinese (zh-CN) UI
- **No build step required** — serve the files directly

---

## Repository Structure

```
/
├── index.html    # App shell, DOM structure, CDN imports
├── app.js        # All application logic (~1,237 lines, IIFE pattern)
├── style.css     # Complete styling system (~1,118 lines)
└── CLAUDE.md     # This file
```

There is **no package.json**, no build tooling, no test framework, and no configuration files. All external dependencies are loaded from CDN at runtime.

---

## External Dependencies (CDN only)

All loaded at the bottom of `index.html`:

| Library | Version | Source |
|---------|---------|--------|
| Firebase App (compat) | 10.8.0 | gstatic CDN |
| Firebase Auth (compat) | 10.8.0 | gstatic CDN |
| Firebase Firestore (compat) | 10.8.0 | gstatic CDN |

Firebase compat mode is intentional — it provides a familiar `firebase.` namespace API.

---

## app.js Architecture

The entire application lives inside a single **IIFE** (`(function() { ... })()`). There is no module system, bundler, or framework.

### Key Sections

| Lines | Section | Responsibility |
|-------|---------|---------------|
| 1–17 | Entry point | IIFE wrapper, DOMContentLoaded listener |
| 18–261 | Firebase module | Auth, Firestore CRUD, real-time sync, config management |
| 264–307 | Utilities | ID generation, date formatting, `escapeHtml`, toast notifications |
| 310–315 | State | `notes[]`, `activeNoteId`, `saveTimeout` |
| 318–353 | DOM refs | Cached element references for all UI components |
| 358–578 | Auth UI | Login/register modal, user profile display, sync status |
| 580–653 | Note management | Create, open, render note list |
| 669–697 | Note saving | Debounced save (300 ms), cloud sync |
| 705–719 | Delete | Confirmation prompt, local + cloud removal |
| 724–726 | Search | Real-time filtering by title/content |
| 731–743 | Toolbar | `document.execCommand()` formatting handlers |
| 748–806 | Image upload | File input, drag-and-drop, clipboard paste → base64 |
| 823–888 | Link insertion | Modal, URL normalization, bookmark card HTML |
| 891–1050 | Voice recording | Web Speech API, Chinese (`zh-CN`), transcript insertion |
| 1053–1166 | Slash menu | Command palette triggered by `/`, keyboard navigation |
| 1189–1207 | Keyboard shortcuts | Ctrl/Cmd+N, S, /, K |

### State Variables

```js
let notes = [];          // In-memory array of all note objects
let activeNoteId = null; // ID of the currently open note
let saveTimeout = null;  // Handle for the debounced save timer
```

### Note Object Shape

```js
{
  id: string,          // Base-36 timestamp + random suffix
  title: string,       // Plain text title
  content: string,     // HTML string (contenteditable output)
  textContent: string, // Stripped plain text (for search)
  icon: string,        // Emoji icon (default: '📄')
  createdAt: number,   // Unix timestamp (ms)
  updatedAt: number    // Unix timestamp (ms)
}
```

### Storage

| Layer | Key | When used |
|-------|-----|-----------|
| `localStorage` | `litenote_notes` | Always (primary offline storage) |
| `localStorage` | `litenote_firebase_config` | Persists user-provided Firebase config |
| Firestore | `users/{uid}/notes/{noteId}` | When authenticated + Firebase configured |

Cloud sync uses a **last-write-wins** strategy based on `updatedAt` timestamps when merging local and remote notes.

---

## index.html Structure

The HTML is a static shell with no server-side templating. Dynamic content is injected by `app.js`.

```
<body>
  .app-container
  ├── .sidebar
  │   ├── .sidebar-header (logo, settings btn, toggle btn)
  │   ├── .auth-section   (guest view / user profile view)
  │   ├── .new-note-btn
  │   ├── .search-box
  │   └── .note-list      ← populated by JS
  └── .main-content
      ├── .empty-state    ← shown when no note is open
      ├── .editor-container
      │   ├── .editor-header (title, date, delete btn)
      │   ├── .toolbar
      │   ├── .editor-body  ← contenteditable
      │   └── .slash-menu
      └── Modals:
          ├── #voiceModal
          ├── #linkModal
          ├── #authModal
          └── #settingsModal
```

---

## style.css Conventions

- **CSS custom properties** (variables) are defined at `:root` (lines 6–31)
- Color palette: white/off-white background, `#37352f` text, `#2eaadc` accent blue, `#eb5757` danger red
- **No CSS preprocessor** — plain CSS only
- Mobile breakpoint: `max-width: 768px`
- Sidebar width: `260px` (fixed, collapses via `.sidebar-collapsed` class toggled by JS)
- Max editor content width: `900px` (centered)

### Key CSS Variables

```css
--primary-bg: #ffffff
--secondary-bg: #fbfbfa
--text-primary: #37352f
--text-secondary: #6b6b6b
--accent-color: #2eaadc
--danger-color: #eb5757
--success-color: #4caf50
--border-color: #e8e8e8
```

---

## Firebase Configuration

Firebase is **not hardcoded**. Users provide their own project config via the Settings modal. The config JSON is stored in `localStorage` under `litenote_firebase_config`.

Required fields: `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`.

The app works fully offline (localStorage only) if Firebase is not configured.

**Firebase Firestore document limit**: 1 MB per document is enforced in `app.js` before saving (line ~86). Base64-encoded images count toward this limit.

---

## Key Conventions

### HTML Manipulation
- All dynamic HTML is injected via `innerHTML` assignments or `document.createElement`
- User-generated note titles are sanitized through `escapeHtml()` before insertion into HTML contexts
- Note content is stored and restored as raw HTML (contenteditable output)

### IDs
- Generated with: `Date.now().toString(36) + Math.random().toString(36).substr(2)`
- Collision probability is negligible for personal note apps

### Debouncing
- Note saves are debounced with a 300 ms timer via `clearTimeout`/`setTimeout`
- Do not remove the debounce — it prevents excessive Firestore writes

### Rich Text Editing
- Uses the deprecated-but-still-functional `document.execCommand()` API
- The slash command menu inserts raw HTML blocks directly into the editor
- Image blocks store full base64 data URLs inline in the note content HTML

### Error Messages
- Auth errors are displayed in Chinese (map in `getAuthErrorMessage()`)
- Toast messages use Chinese text

### Voice Recording
- Language is hardcoded to `zh-CN` (line ~913) — change this if targeting other locales
- Uses the browser's `window.SpeechRecognition` or `window.webkitSpeechRecognition`

---

## Development Workflow

### Running Locally

No build step needed. Simply serve the three files from any HTTP server:

```bash
# Python
python3 -m http.server 8080

# Node.js (npx)
npx serve .

# VS Code: use Live Server extension
```

Then open `http://localhost:8080` in a browser.

### Making Changes

1. Edit `app.js`, `index.html`, or `style.css` directly
2. Reload the browser — no compilation needed
3. Use browser DevTools for debugging (no source maps needed)

### Firebase Setup (for cloud sync testing)

1. Create a Firebase project at https://console.firebase.google.com
2. Enable **Email/Password authentication**
3. Enable **Firestore Database** in test or production mode
4. Add your web app to get the config JSON
5. Paste the config into the LiteNote Settings modal

### Firestore Security Rules (recommended)

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/notes/{noteId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

---

## What Does Not Exist (by design)

- No backend server
- No REST API
- No build process / bundler
- No TypeScript
- No CSS preprocessor
- No testing framework
- No linter / formatter config
- No CI/CD pipeline
- No environment variables (`.env` files)
- No npm/yarn/pnpm

If any of the above are added in the future, update this file accordingly.

---

## Common Tasks for AI Assistants

### Adding a new slash command
1. Add a menu item in the `#slashMenu` list in `index.html`
2. Add a `case` for it in the slash menu handler in `app.js` (around line 1130)
3. Implement the insertion logic, following the pattern of existing commands

### Adding a new toolbar button
1. Add the button HTML to `.toolbar` in `index.html`
2. Add a `data-command` attribute matching an `execCommand` command name, or
3. Add a click handler in the toolbar section of `app.js` (around line 731)

### Changing the editor language / locale
1. Update `lang="zh-CN"` in `<html>` tag in `index.html`
2. Update the voice recognition `lang` property (around line 913 in `app.js`)
3. Update all Chinese string literals in `app.js` (auth errors, toast messages, UI text)

### Adding a new note field
1. Add the field to the note object creation in `app.js` (`createNewNote` / `generateId` area)
2. Update the Firestore save operation to include the new field
3. Update the localStorage save/load logic
4. Update the merge logic in the cloud sync handler

### Modifying styles
- All styles are in `style.css` with no specificity tricks — straightforward class-based targeting
- Use the CSS variables from `:root` for colors rather than hardcoding hex values

---

## Git Conventions

- Branch naming follows: `claude/<description>-<session-id>`
- Commit messages use **Conventional Commits** format: `feat:`, `fix:`, `docs:`, `refactor:`, etc.
- Current feature branch: `claude/claude-md-mm38qqokrxs6r1dm-dbmE7`
- Main branch: `master`
