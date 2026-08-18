/**
 * renderer.js
 * Handles all DOM rendering:
 *   - Text-mode diff panels (coloured spans)
 *   - Canvas-mode panels (PDF.js page render)
 *   - Summary stats & similarity ring
 *   - Page breakdown table
 */

const Renderer = (() => {

  /* ────────────────────────────────
     Utility
  ──────────────────────────────── */

  function _esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* ────────────────────────────────
     Diff HTML builders
  ──────────────────────────────── */

  /**
   * Build highlighted HTML for the OLD (left) panel.
   * Shows: equal (grey), removed (red), modified old text (amber).
   * Skips: pure insertions.
   */
  function buildOldHTML(diffs) {
    let html = '';
    let i = 0;

    while (i < diffs.length) {
      const [op, text] = diffs[i];

      if (op === 0) {
        html += `<span class="diff-equal">${_esc(text)}</span>`;
        i++;
      } else if (op === -1 && i + 1 < diffs.length && diffs[i + 1][0] === 1) {
        // Modification pair — show old version in amber
        html += `<span class="diff-modified" title="Modified">${_esc(text)}</span>`;
        i += 2; // Skip the corresponding insert
      } else if (op === -1) {
        // Pure deletion — show in red with strikethrough
        html += `<span class="diff-removed" title="Removed">${_esc(text)}</span>`;
        i++;
      } else {
        // op === 1, pure insert — not shown on old side
        i++;
      }
    }

    return html || '<span class="diff-equal" style="color:var(--text-500);font-style:italic;">[No content on this page]</span>';
  }

  /**
   * Build highlighted HTML for the NEW (right) panel.
   * Shows: equal (grey), added (green), modified new text (amber).
   * Skips: pure deletions.
   */
  function buildNewHTML(diffs) {
    let html = '';
    let i = 0;

    while (i < diffs.length) {
      const [op, text] = diffs[i];

      if (op === 0) {
        html += `<span class="diff-equal">${_esc(text)}</span>`;
        i++;
      } else if (op === -1 && i + 1 < diffs.length && diffs[i + 1][0] === 1) {
        // Modification pair — show new version in amber
        html += `<span class="diff-modified" title="Modified">${_esc(diffs[i + 1][1])}</span>`;
        i += 2;
      } else if (op === -1) {
        // Pure deletion — not shown on new side
        i++;
      } else {
        // op === 1, pure insertion — show in green
        html += `<span class="diff-added" title="Added">${_esc(text)}</span>`;
        i++;
      }
    }

    return html || '<span class="diff-equal" style="color:var(--text-500);font-style:italic;">[No content on this page]</span>';
  }

  /* ────────────────────────────────
     Text view rendering
  ──────────────────────────────── */

  /**
   * Render the text-mode diff for a given page result.
   * @param {Object} pageResult - entry from comparison.pages[]
   */
  function renderTextView(pageResult) {
    const oldEl = document.getElementById('old-text-content');
    const newEl = document.getElementById('new-text-content');

    if (!pageResult.inOld) {
      oldEl.innerHTML = '';
      _showEl('old-no-page');
    } else {
      _hideEl('old-no-page');
      oldEl.innerHTML = buildOldHTML(pageResult.diffs);
    }

    if (!pageResult.inNew) {
      newEl.innerHTML = '';
      _showEl('new-no-page');
    } else {
      _hideEl('new-no-page');
      newEl.innerHTML = buildNewHTML(pageResult.diffs);
    }
  }

  /* ────────────────────────────────
     Canvas view rendering
  ──────────────────────────────── */

  /**
   * Render PDF pages to canvas elements.
   * @param {PDFDocumentProxy|null} oldPDF
   * @param {PDFDocumentProxy|null} newPDF
   * @param {number} pageNum  1-indexed
   */
  async function renderCanvasView(oldPDF, newPDF, pageNum) {
    const oldCanvas = document.getElementById('canvas-old');
    const newCanvas = document.getElementById('canvas-new');

    if (oldPDF && pageNum <= oldPDF.numPages) {
      _hideEl('old-no-page');
      await PDFExtractor.renderPageToCanvas(oldPDF, pageNum, oldCanvas, _canvasScale());
    } else {
      const ctx = oldCanvas.getContext('2d');
      ctx.clearRect(0, 0, oldCanvas.width, oldCanvas.height);
      _showEl('old-no-page');
    }

    if (newPDF && pageNum <= newPDF.numPages) {
      _hideEl('new-no-page');
      await PDFExtractor.renderPageToCanvas(newPDF, pageNum, newCanvas, _canvasScale());
    } else {
      const ctx = newCanvas.getContext('2d');
      ctx.clearRect(0, 0, newCanvas.width, newCanvas.height);
      _showEl('new-no-page');
    }
  }

  /** Determine canvas scale based on panel width */
  function _canvasScale() {
    const panelW = document.getElementById('panel-old')?.offsetWidth || 600;
    return panelW < 500 ? 1.0 : 1.4;
  }

  /* ────────────────────────────────
     Switch view mode
  ──────────────────────────────── */

  /**
   * Toggle between 'text' and 'canvas' view modes in the panels.
   * @param {'text'|'canvas'} mode
   */
  function setViewMode(mode) {
    const textEls   = document.querySelectorAll('.diff-content');
    const canvasEls = document.querySelectorAll('.canvas-content');
    const btnText   = document.getElementById('btn-text-mode');
    const btnCanvas = document.getElementById('btn-canvas-mode');

    if (mode === 'text') {
      textEls.forEach(el   => el.classList.remove('hidden'));
      canvasEls.forEach(el => el.classList.add('hidden'));
      btnText.classList.add('active');
      btnCanvas.classList.remove('active');
      btnText.setAttribute('aria-pressed', 'true');
      btnCanvas.setAttribute('aria-pressed', 'false');
    } else {
      textEls.forEach(el   => el.classList.add('hidden'));
      canvasEls.forEach(el => el.classList.remove('hidden'));
      btnCanvas.classList.add('active');
      btnText.classList.remove('active');
      btnCanvas.setAttribute('aria-pressed', 'true');
      btnText.setAttribute('aria-pressed', 'false');
    }
  }

  /* ────────────────────────────────
     Summary stats
  ──────────────────────────────── */

  /**
   * Populate the summary statistics panel.
   * @param {Object} summary - from comparison.summary
   */
  function renderSummary(summary) {
    document.getElementById('stat-added').textContent    = summary.totalAdded;
    document.getElementById('stat-removed').textContent  = summary.totalRemoved;
    document.getElementById('stat-modified').textContent = summary.totalModified;
    document.getElementById('stat-pages').textContent    = summary.totalPages;

    // Animate similarity ring
    const pct  = summary.overallSimilarity;
    const fill = document.getElementById('ring-fill');
    const circumference = 251.33;

    document.getElementById('stat-similarity').textContent = pct + '%';

    // Set ring colour based on similarity
    if (pct >= 85) {
      fill.style.stroke = 'var(--green)';
    } else if (pct >= 50) {
      fill.style.stroke = 'var(--amber)';
    } else {
      fill.style.stroke = 'var(--red)';
    }

    // Trigger animation after a short delay (allows transition to run)
    requestAnimationFrame(() => {
      setTimeout(() => {
        fill.style.strokeDashoffset = circumference * (1 - pct / 100);
      }, 120);
    });

    // Update the similarity sub-label
    const label = pct === 100 ? 'Identical'
                : pct >= 85   ? 'Very similar'
                : pct >= 50   ? 'Partially similar'
                : 'Major differences';
    document.getElementById('stat-similarity-label').textContent = label;
  }

  /* ────────────────────────────────
     Page-level similarity badge
  ──────────────────────────────── */

  function updatePageBadge(pageResult) {
    const val = document.getElementById('page-sim-value');
    if (!pageResult) { val.textContent = '—'; return; }
    val.textContent = pageResult.similarity + '%';
  }

  /* ────────────────────────────────
     Breakdown table
  ──────────────────────────────── */

  /**
   * Render the page-by-page breakdown table.
   * @param {Array} pages - comparison.pages[]
   * @param {number} currentPage - currently displayed page (1-indexed)
   * @param {Function} onRowClick - callback(pageNum)
   */
  function renderBreakdownTable(pages, currentPage, onRowClick) {
    const tbody = document.getElementById('page-table-body');
    tbody.innerHTML = '';

    pages.forEach(p => {
      const tr = document.createElement('tr');
      if (p.pageNum === currentPage) tr.classList.add('row-active');

      // Status badge
      let badgeClass, badgeText;
      if (!p.inOld) {
        badgeClass = 'badge-new'; badgeText = 'New page';
      } else if (!p.inNew) {
        badgeClass = 'badge-major'; badgeText = 'Deleted';
      } else if (p.similarity === 100) {
        badgeClass = 'badge-identical'; badgeText = 'Identical';
      } else if (p.similarity >= 60) {
        badgeClass = 'badge-changes';   badgeText = 'Changed';
      } else {
        badgeClass = 'badge-major';     badgeText = 'Major diff';
      }

      // Similarity bar
      const simPct = p.similarity;
      const barColor = simPct >= 85 ? 'var(--green)' : simPct >= 50 ? 'var(--amber)' : 'var(--red)';

      tr.innerHTML = `
        <td>${p.pageNum}</td>
        <td>
          <div class="sim-bar-wrap">
            <div class="sim-bar-bg">
              <div class="sim-bar-fill" style="width:${simPct}%;background:${barColor};"></div>
            </div>
            <span>${simPct}%</span>
          </div>
        </td>
        <td style="color:var(--green-2);">${p.stats.added}</td>
        <td style="color:var(--red-2);">${p.stats.removed}</td>
        <td style="color:var(--amber-2);">${p.stats.modified}</td>
        <td><span class="badge ${badgeClass}">${badgeText}</span></td>
      `;

      tr.addEventListener('click', () => onRowClick(p.pageNum));
      tbody.appendChild(tr);
    });
  }

  /** Highlight the active row in the breakdown table */
  function setActiveTableRow(pageNum) {
    document.querySelectorAll('#page-table-body tr').forEach(tr => {
      tr.classList.remove('row-active');
    });
    const rows = document.querySelectorAll('#page-table-body tr');
    const idx  = pageNum - 1;
    if (rows[idx]) {
      rows[idx].classList.add('row-active');
      rows[idx].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  /* ────────────────────────────────
     File name display
  ──────────────────────────────── */

  function setFilenames(oldName, newName) {
    const oldEl = document.getElementById('old-filename');
    const newEl = document.getElementById('new-filename');
    oldEl.textContent = oldName;
    oldEl.title       = oldName;
    newEl.textContent = newName;
    newEl.title       = newName;
  }

  /* ────────────────────────────────
     Helpers
  ──────────────────────────────── */

  function _showEl(id) { document.getElementById(id)?.classList.remove('hidden'); }
  function _hideEl(id) { document.getElementById(id)?.classList.add('hidden'); }

  /* ────────────────────────────────
     Public API
  ──────────────────────────────── */

  return {
    renderTextView,
    renderCanvasView,
    setViewMode,
    renderSummary,
    updatePageBadge,
    renderBreakdownTable,
    setActiveTableRow,
    setFilenames,
    buildOldHTML,
    buildNewHTML,
  };

})();
