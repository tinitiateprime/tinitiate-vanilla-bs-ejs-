const express = require('express');
const router = express.Router();
const fs = require('fs');
const { fromRoot } = require('../paths');

// ─── In-memory state ───────────────────────────────────────────────────────────
let appState = {
  selectedTemplate: null,
  pages: [],
  sections: {},   // { pageId: [sectionId, ...] }
  pageCounter: 0
};

// ─── Helper: Load GitHub JSON (local file simulating GitHub raw endpoint) ──────
function loadGitHubData() {
  const filePath = fromRoot('data', 'templates.json');
  const raw = fs.readFileSync(filePath, 'utf-8');
  return JSON.parse(raw);
}

// ─── GET /api/data  → templates + sections from "GitHub JSON" ─────────────────
router.get('/data', (req, res) => {
  try {
    const data = loadGitHubData();
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to load data from GitHub JSON' });
  }
});

// ─── POST /api/template  → set chosen template, seed default pages ────────────
router.post('/template', (req, res) => {
  const { templateId } = req.body;
  if (!templateId) return res.status(400).json({ success: false, error: 'templateId required' });

  const data = loadGitHubData();
  const template = data.templates.find(t => t.id === templateId);
  if (!template) return res.status(404).json({ success: false, error: 'Template not found' });

  // Reset state
  appState.selectedTemplate = template;
  appState.pageCounter = 0;
  appState.sections = {};

  // Seed default pages from template
  appState.pages = template.defaultPages.map((name, i) => {
    const id = `page_${++appState.pageCounter}`;
    appState.sections[id] = i === 0 ? [...(template.defaultSections || [])] : [];
    return {
      id,
      name,
      parentId: null,
      level: 0,
      children: []
    };
  });

  res.json({ success: true, state: appState });
});

// ─── GET /api/state  → current builder state ──────────────────────────────────
router.get('/state', (req, res) => {
  res.json({ success: true, state: appState });
});

// ─── POST /api/pages  → add a new page or subpage ─────────────────────────────
router.post('/pages', (req, res) => {
  const { name, parentId } = req.body;
  if (!name) return res.status(400).json({ success: false, error: 'Page name required' });

  const id = `page_${++appState.pageCounter}`;
  const newPage = {
    id,
    name,
    parentId: parentId || null,
    level: 0,
    children: []
  };

  if (parentId) {
    // Find parent and set level
    const parent = findPage(appState.pages, parentId);
    if (parent) {
      newPage.level = parent.level + 1;
      parent.children.push(id);
    }
  }

  appState.pages.push(newPage);
  appState.sections[id] = [];

  res.json({ success: true, page: newPage, state: appState });
});

// ─── DELETE /api/pages/:id  → remove a page ───────────────────────────────────
router.delete('/pages/:id', (req, res) => {
  const { id } = req.params;
  const toDelete = collectPageIds(appState.pages, id);

  appState.pages = appState.pages.filter(p => !toDelete.includes(p.id));
  // Remove from parent's children
  appState.pages.forEach(p => {
    p.children = p.children.filter(cid => !toDelete.includes(cid));
  });
  // Clean sections
  toDelete.forEach(pid => delete appState.sections[pid]);

  res.json({ success: true, state: appState });
});

// ─── POST /api/sections  → add section to a page ──────────────────────────────
router.post('/sections', (req, res) => {
  const { pageId, sectionId } = req.body;
  if (!pageId || !sectionId) return res.status(400).json({ success: false, error: 'pageId and sectionId required' });

  if (!appState.sections[pageId]) appState.sections[pageId] = [];

  const data = loadGitHubData();
  const sectionDef = data.sections.find(s => s.id === sectionId);
  if (!sectionDef) return res.status(404).json({ success: false, error: 'Section not found' });

  // Enforce position rules
  const current = appState.sections[pageId];
  if (sectionDef.position === 'top') {
    // Hero/Navbar go to front (after other tops)
    const lastTopIdx = current.reduce((acc, s, i) => {
      const def = data.sections.find(x => x.id === s);
      return def && def.position === 'top' ? i : acc;
    }, -1);
    current.splice(lastTopIdx + 1, 0, sectionId);
  } else if (sectionDef.position === 'bottom') {
    // Footer always goes to end
    current.push(sectionId);
  } else {
    // Middle sections go before any bottom sections
    const firstBottomIdx = current.findIndex(s => {
      const def = data.sections.find(x => x.id === s);
      return def && def.position === 'bottom';
    });
    if (firstBottomIdx === -1) current.push(sectionId);
    else current.splice(firstBottomIdx, 0, sectionId);
  }

  res.json({ success: true, sections: appState.sections[pageId], state: appState });
});

// ─── DELETE /api/sections  → remove section from a page ───────────────────────
router.delete('/sections', (req, res) => {
  const { pageId, sectionIndex } = req.body;
  if (!pageId || sectionIndex === undefined) return res.status(400).json({ success: false, error: 'pageId and sectionIndex required' });

  if (appState.sections[pageId]) {
    appState.sections[pageId].splice(sectionIndex, 1);
  }

  res.json({ success: true, sections: appState.sections[pageId], state: appState });
});

// ─── POST /api/sections/reorder  → reorder sections ──────────────────────────
router.post('/sections/reorder', (req, res) => {
  const { pageId, from, to } = req.body;
  if (!pageId) return res.status(400).json({ success: false, error: 'pageId required' });

  const sections = appState.sections[pageId];
  if (!sections) return res.status(404).json({ success: false, error: 'Page not found' });

  const [moved] = sections.splice(from, 1);
  sections.splice(to, 0, moved);

  res.json({ success: true, sections });
});

// ─── Helpers ──────────────────────────────────────────────────────────────────
function findPage(pages, id) {
  return pages.find(p => p.id === id);
}

function collectPageIds(pages, rootId) {
  const result = [rootId];
  const page = pages.find(p => p.id === rootId);
  if (page) {
    page.children.forEach(childId => {
      result.push(...collectPageIds(pages, childId));
    });
  }
  return result;
}

module.exports = router;
