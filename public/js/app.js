/**
 * VANILLA Builder — app.js
 * Vanilla JS: all UI interactions, API calls, dynamic rendering
 */

// ── State ──────────────────────────────────────────────────────────────────────
const State = {
  appData:        null,   // Fetched from GitHub JSON via API
  builderState:   null,   // Pages + sections from backend
  activePage:     null,   // Currently selected page id
  addPageParent:  null,   // Parent page id when adding subpage
  dragSrc:        null,   // Drag source index
};

// ── Modal instances ────────────────────────────────────────────────────────────
let addPageModal, addSectionModal, previewModal, exportModal;

// ── Init ───────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  addPageModal    = new bootstrap.Modal(document.getElementById('addPageModal'));
  addSectionModal = new bootstrap.Modal(document.getElementById('addSectionModal'));
  previewModal    = new bootstrap.Modal(document.getElementById('previewModal'));
  exportModal     = new bootstrap.Modal(document.getElementById('exportModal'));

  // Enter key for page name input
  document.getElementById('new-page-name').addEventListener('keydown', e => {
    if (e.key === 'Enter') submitAddPage();
  });

  await Promise.all([fetchData(), fetchState()]);
  startClock();
  feather.replace();
});

// ── Fetch GitHub JSON data ─────────────────────────────────────────────────────
async function fetchData() {
  const res  = await fetch('/api/data');
  const json = await res.json();
  if (json.success) State.appData = json.data;
}

// ── Fetch current builder state ────────────────────────────────────────────────
async function fetchState() {
  const res  = await fetch('/api/state');
  const json = await res.json();
  if (json.success) {
    State.builderState = json.state;
    applyState();
  }
}

// ── Apply state to UI ──────────────────────────────────────────────────────────
function applyState() {
  const { builderState, appData } = State;
  if (!builderState || !appData) return;

  // Template name
  const tpl = builderState.selectedTemplate;
  if (tpl) {
    document.getElementById('template-name-display').textContent = tpl.name.toUpperCase();
  }

  // Render sidebar pages tree
  renderPagesTree(builderState.pages, builderState.sections);

  // Update status bar
  const totalSections = Object.values(builderState.sections).reduce((a,b) => a + b.length, 0);
  document.getElementById('sb-pages').textContent = builderState.pages.length;
  document.getElementById('sb-sections').textContent = totalSections;
  document.getElementById('page-count').textContent = builderState.pages.length;

  // If active page exists, re-render canvas
  if (State.activePage) {
    const pageStillExists = builderState.pages.find(p => p.id === State.activePage);
    if (pageStillExists) renderCanvas(State.activePage);
    else { State.activePage = null; renderEmptyCanvas(); }
  }

  feather.replace();
}

// ── Render pages tree ──────────────────────────────────────────────────────────
function renderPagesTree(pages, sections) {
  const tree = document.getElementById('pages-tree');
  if (!pages || pages.length === 0) {
    tree.innerHTML = `<div style="padding:24px;text-align:center;font-family:var(--font-mono);font-size:0.65rem;color:var(--text-muted);letter-spacing:0.08em;">NO PAGES YET</div>`;
    return;
  }

  // Build ordered render list (root pages first, then children in order)
  const rootPages = pages.filter(p => !p.parentId);
  const html = renderPageItems(rootPages, pages, sections, 0);
  tree.innerHTML = html;
}

function renderPageItems(items, allPages, sections, level) {
  return items.map(page => {
    const children = allPages.filter(p => p.parentId === page.id);
    const sectionCount = (sections[page.id] || []).length;
    const isActive = State.activePage === page.id;
    const indent = level * 16;

    return `
      <div class="page-item" style="padding-left:${8 + indent}px;">
        <button class="page-item-btn ${isActive ? 'active' : ''}"
                onclick="selectPage('${page.id}')">
          <span style="color:${isActive ? 'var(--accent-cyan)' : 'var(--text-muted)'};font-size:11px;flex-shrink:0;">
            ${level === 0 ? '◉' : '└─'}
          </span>
          <span class="page-name">${escapeHtml(page.name)}</span>
          ${sectionCount > 0 ? `<span class="page-section-count">${sectionCount}</span>` : ''}
        </button>
        <button class="add-sub-btn" title="Add subpage" onclick="showAddPageModal('${page.id}')">+</button>
        <button class="del-page-btn section-action-btn" title="Delete page" onclick="deletePage('${page.id}')">✕</button>
      </div>
      ${children.length > 0 ? renderPageItems(children, allPages, sections, level + 1) : ''}
    `;
  }).join('');
}

// ── Select page ────────────────────────────────────────────────────────────────
function selectPage(pageId) {
  State.activePage = pageId;
  renderCanvas(pageId);
  renderPagesTree(State.builderState.pages, State.builderState.sections);
  feather.replace();
}

// ── Render canvas ──────────────────────────────────────────────────────────────
function renderCanvas(pageId) {
  const { builderState, appData } = State;
  const page = builderState.pages.find(p => p.id === pageId);
  if (!page || !appData) return;

  const sectionIds = builderState.sections[pageId] || [];
  const container  = document.getElementById('sections-container');
  const empty      = document.getElementById('canvas-empty');
  const title      = document.getElementById('canvas-page-title');
  const addBtn     = document.getElementById('add-section-canvas-btn');
  const previewBtn = document.getElementById('preview-page-canvas-btn');
  const previewToolbarBtn = document.getElementById('preview-page-toolbar-btn');
  const breadcrumb = document.getElementById('current-page-breadcrumb');
  const countBadge = document.getElementById('section-count-badge');

  title.textContent      = page.name;
  breadcrumb.textContent = buildBreadcrumb(page, builderState.pages);
  countBadge.textContent = sectionIds.length;
  addBtn.style.display   = 'block';
  previewBtn.style.display = 'block';
  previewToolbarBtn.disabled = false;

  if (sectionIds.length === 0) {
    container.innerHTML = '';
    container.appendChild(createEmptyPageState(page.name));
    return;
  }

  // Render section blocks
  container.innerHTML = sectionIds.map((sId, index) => {
    const def = appData.sections.find(s => s.id === sId);
    if (!def) return '';
    return renderSectionBlock(def, index, sectionIds.length);
  }).join('');

  setupDragAndDrop();
  feather.replace();
}

function renderEmptyCanvas() {
  document.getElementById('canvas-page-title').textContent = 'Select a page';
  document.getElementById('current-page-breadcrumb').textContent = '—';
  document.getElementById('add-section-canvas-btn').style.display = 'none';
  document.getElementById('preview-page-canvas-btn').style.display = 'none';
  document.getElementById('preview-page-toolbar-btn').disabled = true;
  document.getElementById('section-count-badge').textContent = '0';
  document.getElementById('sections-container').innerHTML = `
    <div id="canvas-empty">
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" style="color:var(--text-muted);margin-bottom:16px;opacity:0.4;">
        <rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="15" y1="3" x2="15" y2="21"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/>
      </svg>
      <div style="font-family:var(--font-display);font-size:0.75rem;letter-spacing:0.15em;color:var(--text-muted);margin-bottom:8px;">NO PAGE SELECTED</div>
      <div style="font-size:0.85rem;color:var(--text-muted);opacity:0.6;">Select a page from the sidebar to begin building</div>
    </div>
  `;
}

function createEmptyPageState(pageName) {
  const div = document.createElement('div');
  div.id = 'canvas-empty';
  div.innerHTML = `
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" style="color:var(--accent-cyan);margin-bottom:16px;opacity:0.5;">
      <rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/>
    </svg>
    <div style="font-family:var(--font-display);font-size:0.75rem;letter-spacing:0.15em;color:var(--text-muted);margin-bottom:8px;">${escapeHtml(pageName).toUpperCase()} — EMPTY</div>
    <div style="font-size:0.85rem;color:var(--text-muted);opacity:0.6;margin-bottom:20px;">Click "+ Add Section" to start building this page</div>
    <button class="btn-nexus" onclick="showAddSectionModal()">+ Add First Section</button>
  `;
  return div;
}

// ── Render a section block ──────────────────────────────────────────────────────
function renderSectionBlock(def, index, total) {
  const posClass = def.position === 'top' ? 'pos-top' : def.position === 'bottom' ? 'pos-bottom' : 'pos-middle';
  const wireContent = getWireframeContent(def);

  return `
    <div class="section-block" id="section-block-${index}"
         draggable="true"
         ondragstart="onDragStart(event, ${index})"
         ondragover="onDragOver(event, ${index})"
         ondrop="onDrop(event, ${index})"
         ondragleave="onDragLeave(event)">

      <!-- Block Header -->
      <div class="section-block-header">
        <span class="drag-handle" title="Drag to reorder">⠿</span>
        <div class="section-color-dot" style="background:${def.color};box-shadow:0 0 6px ${def.color}40;"></div>
        <div>
          <div class="section-label">${def.position} section</div>
          <div class="section-name">${escapeHtml(def.name)}</div>
        </div>
        <span class="section-position-badge ${posClass}">${def.position}</span>

        <!-- Fields pills -->
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-left:8px;flex:1;">
          ${(def.fields || []).map(f => `
            <span style="font-family:var(--font-mono);font-size:0.55rem;padding:2px 7px;border-radius:10px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);color:var(--text-muted);">${f}</span>
          `).join('')}
        </div>

        <!-- Actions -->
        <div class="section-actions">
          <button class="section-action-btn preview-section-btn" title="Preview section" onclick="previewSection(${index})">
            <i data-feather="eye" style="width:12px;height:12px;"></i>
          </button>
          <button class="section-action-btn del-section-btn" title="Remove section" onclick="deleteSection(${index})">
            <i data-feather="x" style="width:12px;height:12px;"></i>
          </button>
        </div>
      </div>

      <!-- Wireframe Content -->
      <div class="section-block-body">
        ${wireContent}
      </div>
    </div>
  `;
}

// ── Wireframe content per section type ────────────────────────────────────────
function getWireframeContent(def) {
  const c = def.color;
  switch (def.id) {
    case 'hero':
      return `
        <div class="wire-hero" style="border-color:${c}30;background:linear-gradient(90deg,${c}08,transparent);">
          <div style="flex:1;display:flex;flex-direction:column;gap:8px;">
            <div class="wire-line" style="width:60%;background:${c}30;height:14px;border-radius:3px;"></div>
            <div class="wire-line" style="width:40%;height:8px;"></div>
            <div class="wire-btn" style="width:120px;height:28px;border-color:${c}40;background:${c}15;margin-top:4px;display:flex;align-items:center;justify-content:center;">
              <span style="font-family:var(--font-mono);font-size:0.55rem;color:${c};letter-spacing:0.1em;">[ CTA BUTTON ]</span>
            </div>
          </div>
          <div style="width:160px;height:70px;border-radius:6px;background:${c}08;border:1px dashed ${c}30;display:flex;align-items:center;justify-content:center;">
            <span style="font-family:var(--font-mono);font-size:0.55rem;color:${c}60;letter-spacing:0.08em;">MEDIA</span>
          </div>
        </div>`;

    case 'navbar':
      return `
        <div class="wire-nav">
          <div style="width:80px;height:12px;border-radius:2px;background:${c}30;"></div>
          <div class="wire-nav-links">
            ${['HOME','ABOUT','SERVICES','CONTACT'].map(l => `
              <div style="font-family:var(--font-mono);font-size:0.55rem;color:${c}60;letter-spacing:0.08em;">${l}</div>
            `).join('')}
          </div>
          <div style="width:60px;height:20px;border-radius:4px;border:1px dashed ${c}40;display:flex;align-items:center;justify-content:center;">
            <span style="font-family:var(--font-mono);font-size:0.5rem;color:${c}60;">LOGIN</span>
          </div>
        </div>`;

    case 'services':
      return `
        <div>
          <div class="wire-line" style="width:30%;height:10px;margin-bottom:12px;background:${c}25;border-radius:3px;"></div>
          <div class="wire-cards">
            ${[1,2,3].map(i => `
              <div class="wire-card" style="border-color:${c}20;background:${c}05;flex-direction:column;gap:6px;padding:10px;">
                <div style="width:24px;height:24px;border-radius:5px;background:${c}20;"></div>
                <div style="width:70%;height:7px;border-radius:2px;background:${c}20;"></div>
                <div style="width:90%;height:5px;border-radius:2px;background:rgba(255,255,255,0.06);"></div>
                <div style="width:75%;height:5px;border-radius:2px;background:rgba(255,255,255,0.04);"></div>
              </div>
            `).join('')}
          </div>
        </div>`;

    case 'about':
      return `
        <div class="wire-two-col">
          <div style="border:1px dashed ${c}20;border-radius:6px;background:${c}05;height:90px;display:flex;align-items:center;justify-content:center;">
            <span style="font-family:var(--font-mono);font-size:0.55rem;color:${c}50;">IMAGE / MEDIA</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:7px;justify-content:center;">
            <div class="wire-line" style="width:80%;height:10px;background:${c}25;border-radius:3px;"></div>
            <div class="wire-line" style="width:90%;height:6px;"></div>
            <div class="wire-line" style="width:85%;height:6px;"></div>
            <div class="wire-line" style="width:70%;height:6px;"></div>
          </div>
        </div>`;

    case 'contact':
      return `
        <div class="wire-two-col">
          <div class="wire-form">
            <div class="wire-input" style="border-color:${c}25;"></div>
            <div class="wire-input" style="border-color:${c}25;"></div>
            <div style="height:50px;border:1px dashed ${c}20;border-radius:4px;background:rgba(255,255,255,0.01);"></div>
            <div class="wire-btn" style="border-color:${c}40;background:${c}15;height:28px;">
              <span style="font-family:var(--font-mono);font-size:0.55rem;color:${c};letter-spacing:0.08em;">[ SEND MESSAGE ]</span>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;justify-content:center;padding:8px;">
            ${['EMAIL','PHONE','ADDRESS'].map(l => `
              <div style="display:flex;align-items:center;gap:8px;">
                <div style="width:16px;height:16px;border-radius:4px;background:${c}15;border:1px dashed ${c}30;flex-shrink:0;"></div>
                <div style="flex:1;height:6px;border-radius:2px;background:rgba(255,255,255,0.08);"></div>
              </div>
            `).join('')}
          </div>
        </div>`;

    case 'comparison':
      return `
        <div>
          <div class="wire-line" style="width:25%;height:9px;margin-bottom:10px;background:${c}25;border-radius:3px;"></div>
          <div class="wire-table">
            ${[0,1,2,3,4].map(r => `
              <div class="wire-table-row">
                ${[0,1,2,3].map(c2 => `
                  <div class="wire-table-cell" style="${r===0 ? `background:${c}10;` : ''}${c2===0 ? 'font-family:var(--font-mono);' : ''}"></div>
                `).join('')}
              </div>
            `).join('')}
          </div>
        </div>`;

    case 'dashboard':
      return `
        <div>
          <div class="wire-dashboard">
            ${[1,2].map(i => `
              <div class="wire-metric">
                <div style="width:30px;height:7px;border-radius:2px;background:${c}25;"></div>
                <div style="width:45px;height:12px;border-radius:2px;background:${c}35;"></div>
              </div>
            `).join('')}
            <div class="wire-chart">
              ${[40,70,50,80,60,90,55].map(h => `
                <div class="wire-bar-chart" style="height:${h}%;background:${c}30;"></div>
              `).join('')}
            </div>
          </div>
        </div>`;

    case 'login':
      return `
        <div style="max-width:280px;margin:0 auto;">
          <div class="wire-line" style="width:40%;height:12px;margin:0 auto 14px;background:${c}25;border-radius:3px;"></div>
          <div class="wire-form">
            <div class="wire-input" style="border-color:${c}25;"></div>
            <div class="wire-input" style="border-color:${c}25;"></div>
            <div class="wire-btn" style="border-color:${c}40;background:${c}20;height:32px;">
              <span style="font-family:var(--font-mono);font-size:0.55rem;color:${c};letter-spacing:0.1em;">[ LOGIN ]</span>
            </div>
            <div style="text-align:center;">
              <div style="width:60%;height:5px;border-radius:2px;background:rgba(255,255,255,0.06);margin:0 auto;"></div>
            </div>
          </div>
        </div>`;

    case 'signup':
      return `
        <div style="max-width:320px;margin:0 auto;">
          <div class="wire-line" style="width:40%;height:12px;margin:0 auto 14px;background:${c}25;border-radius:3px;"></div>
          <div class="wire-form">
            <div class="wire-two-col" style="gap:8px;">
              <div class="wire-input" style="border-color:${c}25;"></div>
              <div class="wire-input" style="border-color:${c}25;"></div>
            </div>
            <div class="wire-input" style="border-color:${c}25;"></div>
            <div class="wire-input" style="border-color:${c}25;"></div>
            <div class="wire-btn" style="border-color:${c}40;background:${c}20;height:32px;">
              <span style="font-family:var(--font-mono);font-size:0.55rem;color:${c};letter-spacing:0.1em;">[ CREATE ACCOUNT ]</span>
            </div>
          </div>
        </div>`;

    case 'cart':
      return `
        <div class="wire-two-col">
          <div>
            ${[1,2].map(i => `
              <div class="wire-cart-item">
                <div class="wire-cart-thumb"></div>
                <div style="flex:1;display:flex;flex-direction:column;gap:4px;">
                  <div class="wire-line" style="width:70%;"></div>
                  <div class="wire-line" style="width:40%;height:6px;background:${c}20;"></div>
                </div>
                <div style="width:40px;height:20px;border-radius:3px;border:1px dashed ${c}25;background:${c}08;display:flex;align-items:center;justify-content:center;font-family:var(--font-mono);font-size:0.5rem;color:${c}60;">QTY</div>
              </div>
            `).join('')}
          </div>
          <div style="border:1px dashed ${c}20;border-radius:6px;padding:12px;display:flex;flex-direction:column;gap:8px;">
            <div style="display:flex;justify-content:space-between;">
              <div class="wire-line" style="width:40%;"></div>
              <div class="wire-line" style="width:25%;background:${c}25;"></div>
            </div>
            <div style="border-top:1px dashed rgba(255,255,255,0.08);padding-top:8px;"></div>
            <div class="wire-btn" style="border-color:${c}40;background:${c}15;height:32px;">
              <span style="font-family:var(--font-mono);font-size:0.55rem;color:${c};letter-spacing:0.08em;">[ CHECKOUT ]</span>
            </div>
          </div>
        </div>`;

    case 'footer':
      return `
        <div class="wire-footer-grid">
          <div class="wire-footer-col">
            <div class="wire-line" style="width:70%;height:10px;background:rgba(255,255,255,0.12);border-radius:2px;"></div>
            <div class="wire-line" style="width:90%;"></div>
            <div class="wire-line" style="width:80%;"></div>
            <div style="display:flex;gap:5px;margin-top:4px;">
              ${[1,2,3].map(i => `<div style="width:18px;height:18px;border-radius:3px;background:rgba(255,255,255,0.06);border:1px dashed rgba(255,255,255,0.1);"></div>`).join('')}
            </div>
          </div>
          ${[1,2,3].map(col => `
            <div class="wire-footer-col">
              <div class="wire-line" style="width:60%;height:8px;background:rgba(255,255,255,0.1);border-radius:2px;"></div>
              ${[1,2,3].map(r => `<div class="wire-line" style="width:${50+r*10}%;"></div>`).join('')}
            </div>
          `).join('')}
        </div>
        <div style="border-top:1px dashed rgba(255,255,255,0.06);margin-top:10px;padding-top:8px;">
          <div class="wire-line" style="width:30%;height:5px;margin:0 auto;"></div>
        </div>`;

    default:
      return `
        <div class="wire-skeleton" style="height:60px;">
          [ ${def.name.toUpperCase()} WIREFRAME ]
        </div>`;
  }
}

// ── Add page flow ──────────────────────────────────────────────────────────────
function showAddPageModal(parentId) {
  State.addPageParent = parentId || null;
  document.getElementById('new-page-name').value = '';

  const parentDisplay = document.getElementById('parent-page-display');
  const parentName    = document.getElementById('parent-page-name');

  if (parentId && State.builderState) {
    const parent = State.builderState.pages.find(p => p.id === parentId);
    parentDisplay.style.display = 'block';
    parentName.textContent = parent ? parent.name : parentId;
  } else {
    parentDisplay.style.display = 'none';
  }

  addPageModal.show();
  setTimeout(() => document.getElementById('new-page-name').focus(), 300);
}

async function submitAddPage() {
  const name = document.getElementById('new-page-name').value.trim();
  if (!name) { showToast('Please enter a page name', 'warn'); return; }

  const res  = await fetch('/api/pages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, parentId: State.addPageParent })
  });
  const json = await res.json();

  if (json.success) {
    State.builderState = json.state;
    addPageModal.hide();
    applyState();
    showToast(`Page "${name}" created`);
    // Auto-select the new page
    selectPage(json.page.id);
  }
}

async function deletePage(pageId) {
  const page = State.builderState.pages.find(p => p.id === pageId);
  if (!page) return;
  if (!confirm(`Delete "${page.name}" and all its subpages?`)) return;

  const res  = await fetch(`/api/pages/${pageId}`, { method: 'DELETE' });
  const json = await res.json();

  if (json.success) {
    State.builderState = json.state;
    if (State.activePage === pageId) { State.activePage = null; renderEmptyCanvas(); }
    applyState();
    showToast(`Page deleted`);
  }
}

// ── Add section flow ───────────────────────────────────────────────────────────
function showAddSectionModal() {
  if (!State.activePage) { showToast('Select a page first', 'warn'); return; }
  if (!State.appData)    return;

  const list = document.getElementById('section-options-list');
  list.innerHTML = State.appData.sections.map(s => `
    <div class="section-option" style="--option-color:${s.color}" onclick="addSection('${s.id}')">
      <div class="section-option-icon" style="border-color:${s.color}40;background:${s.color}08;">
        <i data-feather="${s.icon}" style="width:16px;height:16px;color:${s.color};"></i>
      </div>
      <div class="section-option-info">
        <div class="section-option-name">${s.name}</div>
        <div class="section-option-desc">${s.description}</div>
      </div>
      <button type="button" class="section-option-preview" style="border-color:${s.color}50;color:${s.color};" onclick="event.stopPropagation(); previewSectionDefinition('${s.id}')">
        <i data-feather="eye" style="width:12px;height:12px;"></i> Preview
      </button>
      <div class="section-option-pos" style="border-color:${s.color}50;color:${s.color};">${s.position}</div>
    </div>
  `).join('');

  addSectionModal.show();
  feather.replace();
}

async function addSection(sectionId) {
  const pageId = State.activePage;
  if (!pageId) return;

  const res  = await fetch('/api/sections', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pageId, sectionId })
  });
  const json = await res.json();

  if (json.success) {
    State.builderState = json.state;
    addSectionModal.hide();
    applyState();
    const def = State.appData.sections.find(s => s.id === sectionId);
    showToast(`"${def ? def.name : sectionId}" added`);
  }
}

async function deleteSection(index) {
  const pageId = State.activePage;
  if (!pageId) return;

  const res  = await fetch('/api/sections', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pageId, sectionIndex: index })
  });
  const json = await res.json();

  if (json.success) {
    State.builderState = json.state;
    applyState();
    showToast('Section removed');
  }
}

async function clearPageSections() {
  if (!State.activePage) { showToast('No page selected', 'warn'); return; }
  if (!confirm('Clear all sections from this page?')) return;

  const sections = (State.builderState.sections[State.activePage] || []).length;
  for (let i = sections - 1; i >= 0; i--) {
    await fetch('/api/sections', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageId: State.activePage, sectionIndex: i })
    });
  }
  await fetchState();
  showToast('Page cleared');
}

// ── Drag and drop reorder ──────────────────────────────────────────────────────
function setupDragAndDrop() {
  const blocks = document.querySelectorAll('.section-block');
  blocks.forEach(block => {
    block.addEventListener('dragstart', e => {
      State.dragSrc = parseInt(block.id.split('-').pop());
      block.classList.add('dragging');
    });
    block.addEventListener('dragend', () => {
      block.classList.remove('dragging');
      document.querySelectorAll('.section-block').forEach(b => b.classList.remove('drag-over'));
    });
    block.addEventListener('dragover', e => {
      e.preventDefault();
      block.classList.add('drag-over');
    });
    block.addEventListener('dragleave', () => block.classList.remove('drag-over'));
    block.addEventListener('drop', async e => {
      e.preventDefault();
      const to = parseInt(block.id.split('-').pop());
      if (State.dragSrc === null || State.dragSrc === to) return;

      const res  = await fetch('/api/sections/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pageId: State.activePage, from: State.dragSrc, to })
      });
      const json = await res.json();
      if (json.success) {
        State.builderState.sections[State.activePage] = json.sections;
        renderCanvas(State.activePage);
        feather.replace();
      }
    });
  });
}

function onDragStart(e, idx) { State.dragSrc = idx; }
function onDragOver(e, idx)  { e.preventDefault(); }
function onDragLeave(e)      {}
function onDrop(e, idx)      { e.preventDefault(); }

// ── Preview ───────────────────────────────────────────────────────────────────
function showPagePreview() {
  const page = getActivePage();
  if (!page) { showToast('Select a page first', 'warn'); return; }

  const sectionIds = State.builderState.sections[page.id] || [];
  renderPreviewModal(`${page.name} Preview`, page, sectionIds);
}

function previewSection(index) {
  const page = getActivePage();
  if (!page) { showToast('Select a page first', 'warn'); return; }

  const sectionId = (State.builderState.sections[page.id] || [])[index];
  const def = State.appData.sections.find(s => s.id === sectionId);
  if (!def) return;

  renderPreviewModal(`${def.name} Preview`, page, [sectionId]);
}

function previewSectionDefinition(sectionId) {
  const page = getActivePage();
  if (!page) { showToast('Select a page first', 'warn'); return; }

  const def = State.appData.sections.find(s => s.id === sectionId);
  if (!def) return;

  addSectionModal.hide();
  renderPreviewModal(`${def.name} Preview`, page, [sectionId]);
}

function renderPreviewModal(title, page, sectionIds) {
  const output = document.getElementById('page-preview-output');
  const titleEl = document.getElementById('preview-page-title');
  const urlEl = document.getElementById('preview-page-url');

  titleEl.textContent = title;
  urlEl.textContent = `/preview/${getPageSlug(page.name)}`;

  if (!sectionIds.length) {
    output.innerHTML = `
      <div class="preview-site">
        <div class="preview-empty">${escapeHtml(page.name)} has no sections yet.</div>
      </div>
    `;
  } else {
    output.innerHTML = `
      <div class="preview-site">
        ${sectionIds.map((sectionId, index) => {
          const def = State.appData.sections.find(s => s.id === sectionId);
          return def ? renderPreviewSection(def, page, index) : '';
        }).join('')}
      </div>
    `;
  }

  previewModal.show();
}

function renderPreviewSection(def, page, index) {
  const color = def.color || '#00d4ff';
  const pageName = escapeHtml(page.name);
  const brand = escapeHtml(getPreviewBrand());
  const fields = (def.fields || []).map(escapeHtml);
  const style = `--preview-color:${color};`;

  switch (def.id) {
    case 'navbar':
      return `
        <section class="preview-nav" style="${style}">
          <div class="preview-brand">${brand}</div>
          <div class="preview-nav-links">
            ${getPreviewNavLinks(page).map(name => `<span>${escapeHtml(name)}</span>`).join('')}
          </div>
          <button class="preview-btn" type="button">Start</button>
        </section>`;

    case 'hero':
      return `
        <section class="preview-section" style="${style}background:linear-gradient(135deg,#ffffff 0%,var(--preview-soft) 100%);">
          <div class="preview-grid-2">
            <div>
              <div class="preview-kicker">${brand}</div>
              <h1>${pageName} built for a sharper launch.</h1>
              <p style="max-width:620px;margin-top:18px;">A polished first screen with a clear message, focused action, and room for product or brand storytelling.</p>
              <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:26px;">
                <button class="preview-btn" type="button">${fields[2] || 'Get Started'}</button>
                <button class="preview-btn" type="button" style="background:#fff;color:#0f172a;border:1px solid #dbe4ee;">Learn More</button>
              </div>
            </div>
            <div class="preview-visual">${fields[0] || 'Hero Media'}</div>
          </div>
        </section>`;

    case 'services':
      return `
        <section class="preview-section" style="${style}">
          <div class="preview-kicker">${fields[0] || 'Services'}</div>
          <h2>Everything ${brand} needs to move faster.</h2>
          <p style="max-width:640px;margin-top:12px;">Highlight core offerings with compact, scan-friendly cards that work well on desktop and mobile.</p>
          <div class="preview-card-grid">
            ${['Strategy', 'Design', 'Delivery'].map((name, i) => `
              <div class="preview-card">
                <div class="preview-icon-box">${i + 1}</div>
                <h3>${fields[i + 1] || name}</h3>
                <p style="margin-top:8px;">Focused service copy with a clear benefit for visitors.</p>
              </div>
            `).join('')}
          </div>
        </section>`;

    case 'about':
      return `
        <section class="preview-section" style="${style}">
          <div class="preview-grid-2">
            <div class="preview-visual">${fields[2] || 'Brand Image'}</div>
            <div>
              <div class="preview-kicker">About</div>
              <h2>${fields[0] || `About ${brand}`}</h2>
              <p style="margin-top:14px;">${fields[1] || 'A concise story section for trust, background, values, and the reasons customers should choose this brand.'}</p>
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:24px;">
                ${['10+', '98%', '24/7'].map((stat, i) => `
                  <div>
                    <div style="font-size:1.5rem;font-weight:900;color:${color};">${stat}</div>
                    <p style="font-size:0.85rem;">${['Years', 'Satisfaction', 'Support'][i]}</p>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        </section>`;

    case 'contact':
      return `
        <section class="preview-section" style="${style}">
          <div class="preview-grid-2">
            <div>
              <div class="preview-kicker">Contact</div>
              <h2>Let visitors reach ${brand} quickly.</h2>
              <p style="margin-top:14px;">A clean contact area with space for direct details and a simple lead form.</p>
              <div style="display:grid;gap:10px;margin-top:22px;">
                ${['Email', 'Phone', 'Address'].map((label, i) => `
                  <p><strong style="color:#0f172a;">${fields[i] || label}:</strong> hello@example.com</p>
                `).join('')}
              </div>
            </div>
            <div class="preview-card">
              <div class="preview-form">
                <div class="preview-input"></div>
                <div class="preview-input"></div>
                <div class="preview-input" style="height:92px;"></div>
                <button class="preview-btn" type="button">Send Message</button>
              </div>
            </div>
          </div>
        </section>`;

    case 'comparison':
      return `
        <section class="preview-section" style="${style}">
          <div class="preview-kicker">Compare</div>
          <h2>Choose the right plan with confidence.</h2>
          <table class="preview-table">
            <thead>
              <tr>${['Feature', fields[0] || 'Plan A', fields[1] || 'Plan B', fields[2] || 'Plan C'].map(h => `<th>${h}</th>`).join('')}</tr>
            </thead>
            <tbody>
              ${['Core tools', 'Advanced reports', 'Priority support'].map((row, i) => `
                <tr>
                  <td>${row}</td>
                  <td>${i === 2 ? '-' : 'Included'}</td>
                  <td>Included</td>
                  <td>Included</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </section>`;

    case 'dashboard':
      return `
        <section class="preview-section" style="${style}">
          <div class="preview-kicker">Dashboard</div>
          <h2>Track the signals that matter.</h2>
          <div class="preview-dashboard-grid">
            ${['Revenue', 'Users'].map((label, i) => `
              <div class="preview-metric">
                <p>${fields[i] || label}</p>
                <div style="font-size:2rem;font-weight:900;color:#0f172a;margin-top:6px;">${i ? '12.8k' : '$48k'}</div>
              </div>
            `).join('')}
            <div class="preview-card preview-chart">
              ${[35, 68, 48, 82, 58, 92, 70].map(height => `<span style="height:${height}%;"></span>`).join('')}
            </div>
          </div>
        </section>`;

    case 'login':
      return renderAuthPreview(style, 'Welcome back', fields[2] || 'Login', ['Email', 'Password']);

    case 'signup':
      return renderAuthPreview(style, 'Create your account', fields[3] || 'Create Account', ['Name', 'Email', 'Password', 'Confirm Password']);

    case 'cart':
      return `
        <section class="preview-section" style="${style}">
          <div class="preview-kicker">Cart</div>
          <h2>Your cart is ready for checkout.</h2>
          <div class="preview-grid-2" style="align-items:start;margin-top:24px;">
            <div style="display:grid;gap:12px;">
              ${['Website Starter', 'Launch Add-on'].map((item, i) => `
                <div class="preview-card" style="display:flex;align-items:center;gap:14px;">
                  <div class="preview-icon-box" style="margin:0;">${i + 1}</div>
                  <div style="flex:1;">
                    <h3>${item}</h3>
                    <p>Qty ${i + 1}</p>
                  </div>
                  <strong>$${i ? '79' : '149'}</strong>
                </div>
              `).join('')}
            </div>
            <div class="preview-card">
              <h3>Order Summary</h3>
              <p style="display:flex;justify-content:space-between;margin-top:14px;"><span>Subtotal</span><strong>$228</strong></p>
              <p style="display:flex;justify-content:space-between;margin-top:8px;"><span>Total</span><strong>$228</strong></p>
              <button class="preview-btn" type="button" style="width:100%;margin-top:18px;">Checkout</button>
            </div>
          </div>
        </section>`;

    case 'footer':
      return `
        <section class="preview-section preview-footer" style="${style}">
          <div class="preview-card-grid">
            <div>
              <h3 style="color:#fff;">${brand}</h3>
              <p style="margin-top:10px;">A compact footer for links, social profiles, and copyright details.</p>
            </div>
            ${['Company', 'Resources', 'Social'].map(group => `
              <div>
                <h3 style="color:#fff;">${group}</h3>
                <p style="margin-top:10px;">Overview</p>
                <p>Updates</p>
                <p>Contact</p>
              </div>
            `).join('')}
          </div>
          <p style="border-top:1px solid rgba(255,255,255,0.12);margin-top:28px;padding-top:18px;">Copyright 2026 ${brand}. All rights reserved.</p>
        </section>`;

    default:
      return `
        <section class="preview-section" style="${style}">
          <div class="preview-kicker">Section ${index + 1}</div>
          <h2>${escapeHtml(def.name)}</h2>
          <p style="margin-top:12px;">${escapeHtml(def.description || 'Preview content for this section.')}</p>
        </section>`;
  }
}

function renderAuthPreview(style, heading, buttonLabel, inputs) {
  return `
    <section class="preview-section" style="${style}">
      <div class="preview-card" style="max-width:420px;margin:0 auto;">
        <div class="preview-kicker">Account</div>
        <h2>${heading}</h2>
        <div class="preview-form" style="margin-top:20px;">
          ${inputs.map(label => `
            <div>
              <p style="font-size:0.82rem;font-weight:700;margin-bottom:6px;">${label}</p>
              <div class="preview-input"></div>
            </div>
          `).join('')}
          <button class="preview-btn" type="button">${buttonLabel}</button>
        </div>
      </div>
    </section>`;
}

// ── Export ─────────────────────────────────────────────────────────────────────
function showExportModal() {
  const json = JSON.stringify(State.builderState, null, 2);
  document.getElementById('export-json').textContent = json;
  exportModal.show();
}

function copyExport() {
  navigator.clipboard.writeText(document.getElementById('export-json').textContent);
  showToast('Copied to clipboard!');
}

function downloadExport() {
  const json = document.getElementById('export-json').textContent;
  const blob = new Blob([json], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = 'vanilla-builder-state.json';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Download started');
}

// ── Toast notifications ────────────────────────────────────────────────────────
function showToast(message, type = 'success') {
  const container = document.getElementById('nexus-toast-container');
  const toast     = document.createElement('div');
  toast.className = 'nexus-toast';

  const colors = { success: 'var(--accent-cyan)', warn: 'var(--accent-purple)', error: '#ff5050' };
  const icons  = { success: '◈', warn: '⚠', error: '✕' };

  toast.style.borderColor = colors[type] || colors.success;
  toast.style.color       = colors[type] || colors.success;
  toast.innerHTML         = `${icons[type] || '◈'} &nbsp; ${message}`;

  container.appendChild(toast);
  setTimeout(() => { toast.style.opacity = '0'; toast.style.transition = 'opacity 0.3s'; setTimeout(() => toast.remove(), 300); }, 2500);
}

// ── Clock ──────────────────────────────────────────────────────────────────────
function startClock() {
  const tick = () => {
    const el = document.getElementById('sb-time');
    if (el) el.textContent = new Date().toLocaleTimeString('en-US', { hour12: false });
  };
  tick();
  setInterval(tick, 1000);
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function getActivePage() {
  if (!State.activePage || !State.builderState) return null;
  return State.builderState.pages.find(p => p.id === State.activePage) || null;
}

function getPreviewBrand() {
  return State.builderState?.selectedTemplate?.name || 'VANILLA';
}

function getPreviewNavLinks(activePage) {
  const rootPages = (State.builderState?.pages || []).filter(p => !p.parentId);
  const links = rootPages.length ? rootPages.map(p => p.name) : [activePage.name];
  return links.slice(0, 5);
}

function getPageSlug(name) {
  const slug = String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return slug || 'page';
}

function buildBreadcrumb(page, allPages) {
  const parts = [page.name];
  let current = page;
  let limit   = 10;
  while (current.parentId && limit-- > 0) {
    const parent = allPages.find(p => p.id === current.parentId);
    if (!parent) break;
    parts.unshift(parent.name);
    current = parent;
  }
  return parts.join(' › ');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
