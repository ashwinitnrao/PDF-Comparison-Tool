/**
 * app.js
 * Main application controller.
 * Manages state, events, view transitions, and orchestrates all modules.
 */

const App = (() => {

  /* ─────────────────────────────────
     Application State
  ───────────────────────────────── */
  const state = {
    oldFile:     null,   // File object
    newFile:     null,   // File object
    oldPDF:      null,   // PDFDocumentProxy
    newPDF:      null,   // PDFDocumentProxy
    oldPages:    [],     // [{pageNum, text, hasText}]
    newPages:    [],     // [{pageNum, text, hasText}]
    comparison:  null,   // result from Comparator.compare()
    currentPage: 1,
    totalPages:  1,
    viewMode:    'text', // 'text' | 'canvas'
  };

  /* ─────────────────────────────────
     View helpers
  ───────────────────────────────── */

  function _showView(id) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById(id).classList.add('active');
  }

  function _showError(msg) {
    const el = document.getElementById('error-msg');
    el.textContent = msg;
    el.classList.remove('hidden');
    setTimeout(() => el.classList.add('hidden'), 5000);
  }

  function _hideError() {
    document.getElementById('error-msg').classList.add('hidden');
  }

  /* ─────────────────────────────────
     Upload zone setup
  ───────────────────────────────── */

  function _setupZone(zoneId, inputId, side) {
    const zone  = document.getElementById(zoneId);
    const input = document.getElementById(inputId);

    // Click triggers file input
    zone.addEventListener('click', () => input.click());
    zone.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });

    // File input change
    input.addEventListener('change', () => {
      if (input.files[0]) _handleFile(input.files[0], side, zone);
    });

    // Drag events
    zone.addEventListener('dragover', e => {
      e.preventDefault();
      zone.classList.add('drag-over');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
    zone.addEventListener('drop', e => {
      e.preventDefault();
      zone.classList.remove('drag-over');
      const file = e.dataTransfer.files[0];
      if (file) _handleFile(file, side, zone);
    });
  }

  function _handleFile(file, side, zone) {
    // Validate PDF
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      _showError(`"${file.name}" is not a PDF file. Please upload a PDF.`);
      return;
    }
    // Warn on large files (> 50 MB)
    if (file.size > 52428800) {
      _showError(`Warning: "${file.name}" is very large (${(file.size/1048576).toFixed(1)} MB). Processing may be slow.`);
    }

    _hideError();

    // Store file
    if (side === 'old') {
      state.oldFile = file;
      document.getElementById('old-file-name').textContent = file.name;
      document.getElementById('zone-old-icon').innerHTML = _checkIcon();
    } else {
      state.newFile = file;
      document.getElementById('new-file-name').textContent = file.name;
      document.getElementById('zone-new-icon').innerHTML = _checkIcon();
    }

    zone.classList.add('has-file');
    _updateCompareButton();
  }

  function _checkIcon() {
    return `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
  }

  function _updateCompareButton() {
    const btn = document.getElementById('btn-compare');
    const ready = !!(state.oldFile && state.newFile);
    btn.disabled = !ready;
    btn.setAttribute('aria-disabled', String(!ready));
    if (ready) btn.classList.add('ready');
    else        btn.classList.remove('ready');
  }

  /* ─────────────────────────────────
     Processing view helpers
  ───────────────────────────────── */

  const STEPS = ['step-load', 'step-extract', 'step-compare', 'step-render'];

  function _setStep(activeIndex) {
    STEPS.forEach((id, i) => {
      const el = document.getElementById(id);
      el.classList.remove('step-active', 'step-done');
      if (i < activeIndex)  el.classList.add('step-done');
      if (i === activeIndex) el.classList.add('step-active');
    });
  }

  function _setStatus(msg) {
    document.getElementById('processing-status').textContent = msg;
  }

  /* ─────────────────────────────────
     Main comparison flow
  ───────────────────────────────── */

  async function _startComparison() {
    if (!state.oldFile || !state.newFile) return;

    _showView('view-processing');

    try {
      /* Step 1 — Load PDFs */
      _setStep(0);
      _setStatus('Loading PDF documents…');
      const [oldBuffer, newBuffer] = await Promise.all([
        PDFExtractor.readFileAsArrayBuffer(state.oldFile),
        PDFExtractor.readFileAsArrayBuffer(state.newFile),
      ]);

      state.oldPDF = await PDFExtractor.loadPDF(oldBuffer);
      state.newPDF = await PDFExtractor.loadPDF(newBuffer);

      /* Step 2 — Extract text */
      _setStep(1);
      _setStatus('Extracting text content…');
      state.oldPages = await PDFExtractor.extractAllPages(state.oldPDF);
      state.newPages = await PDFExtractor.extractAllPages(state.newPDF);

      /* Step 3 — Compare */
      _setStep(2);
      _setStatus('Comparing pages…');
      // Yield to the browser so the UI updates
      await _tick();
      state.comparison = Comparator.compare(state.oldPages, state.newPages);

      /* Step 4 — Render */
      _setStep(3);
      _setStatus('Generating results…');
      await _tick();
      _renderComparisonView();

      // Mark all done then switch
      STEPS.forEach(id => {
        const el = document.getElementById(id);
        el.classList.remove('step-active');
        el.classList.add('step-done');
      });

      _showView('view-comparison');

    } catch (err) {
      console.error('Comparison failed:', err);
      _showView('view-upload');
      _showError('An error occurred during comparison: ' + err.message);
    }
  }

  /* Small async tick to allow UI repaint */
  function _tick() {
    return new Promise(r => setTimeout(r, 30));
  }

  /* ─────────────────────────────────
     Render the comparison view
  ───────────────────────────────── */

  function _renderComparisonView() {
    const { comparison, oldFile, newFile } = state;
    const { summary, pages } = comparison;

    state.totalPages  = summary.totalPages;
    state.currentPage = 1;
    state.viewMode    = 'text';

    // File names
    Renderer.setFilenames(oldFile.name, newFile.name);

    // Summary stats + ring
    Renderer.renderSummary(summary);

    // Page count display
    document.getElementById('total-pages-display').textContent = summary.totalPages;
    document.getElementById('page-input').max = summary.totalPages;

    // Breakdown table
    Renderer.renderBreakdownTable(pages, 1, _navigateToPage);

    // Set default to text mode
    Renderer.setViewMode('text');

    // Render page 1
    _renderPage(1);
  }

  /* ─────────────────────────────────
     Page rendering
  ───────────────────────────────── */

  function _renderPage(pageNum) {
    const pages = state.comparison?.pages;
    if (!pages) return;

    const pageResult = pages[pageNum - 1];
    if (!pageResult) return;

    state.currentPage = pageNum;

    // Update page input
    document.getElementById('page-input').value = pageNum;

    // Nav buttons
    document.getElementById('btn-prev-page').disabled = pageNum <= 1;
    document.getElementById('btn-next-page').disabled = pageNum >= state.totalPages;

    // Page similarity badge
    Renderer.updatePageBadge(pageResult);

    // Render content
    if (state.viewMode === 'text') {
      Renderer.renderTextView(pageResult);
    } else {
      Renderer.renderCanvasView(state.oldPDF, state.newPDF, pageNum);
    }

    // Table active row
    Renderer.setActiveTableRow(pageNum);

    // Scroll panels to top
    document.getElementById('old-panel-body').scrollTop = 0;
    document.getElementById('new-panel-body').scrollTop = 0;
  }

  function _navigateToPage(pageNum) {
    const n = parseInt(pageNum, 10);
    if (isNaN(n) || n < 1 || n > state.totalPages) return;
    _renderPage(n);
  }

  /* ─────────────────────────────────
     Event listeners
  ───────────────────────────────── */

  function _setupEvents() {
    /* Upload zones */
    _setupZone('zone-old', 'file-old', 'old');
    _setupZone('zone-new', 'file-new', 'new');

    /* Compare button */
    document.getElementById('btn-compare').addEventListener('click', _startComparison);

    /* Back button */
    document.getElementById('btn-new-comparison').addEventListener('click', _resetToUpload);

    /* Download report */
    document.getElementById('btn-download-report').addEventListener('click', () => {
      if (!state.comparison) return;
      Report.download(state.comparison, {
        oldName:   state.oldFile?.name || 'old.pdf',
        newName:   state.newFile?.name || 'new.pdf',
        timestamp: new Date().toLocaleString(),
      });
    });

    /* Page navigation — prev */
    document.getElementById('btn-prev-page').addEventListener('click', () => {
      _navigateToPage(state.currentPage - 1);
    });

    /* Page navigation — next */
    document.getElementById('btn-next-page').addEventListener('click', () => {
      _navigateToPage(state.currentPage + 1);
    });

    /* Page number input */
    const pageInput = document.getElementById('page-input');
    pageInput.addEventListener('change', () => _navigateToPage(pageInput.value));
    pageInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') _navigateToPage(pageInput.value);
    });

    /* Keyboard arrow navigation (when comparison view is active) */
    document.addEventListener('keydown', e => {
      if (!document.getElementById('view-comparison').classList.contains('active')) return;
      // Don't interfere when input is focused
      if (document.activeElement === pageInput) return;
      if (e.key === 'ArrowLeft'  || e.key === 'ArrowUp')   _navigateToPage(state.currentPage - 1);
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown')  _navigateToPage(state.currentPage + 1);
    });

    /* View mode toggle */
    document.getElementById('btn-text-mode').addEventListener('click', () => {
      if (state.viewMode === 'text') return;
      state.viewMode = 'text';
      Renderer.setViewMode('text');
      if (state.comparison) _renderPage(state.currentPage);
    });

    document.getElementById('btn-canvas-mode').addEventListener('click', () => {
      if (state.viewMode === 'canvas') return;
      state.viewMode = 'canvas';
      Renderer.setViewMode('canvas');
      if (state.comparison) _renderPage(state.currentPage);
    });

    /* Breakdown table toggle */
    const toggleBtn  = document.getElementById('breakdown-toggle');
    const toggleBody = document.getElementById('breakdown-body');
    toggleBtn.addEventListener('click', () => {
      const expanded = toggleBtn.getAttribute('aria-expanded') === 'true';
      toggleBtn.setAttribute('aria-expanded', String(!expanded));
      toggleBody.classList.toggle('collapsed', expanded);
    });
  }

  /* ─────────────────────────────────
     Reset to upload view
  ───────────────────────────────── */

  function _resetToUpload() {
    // Clear state
    state.oldFile    = null;
    state.newFile    = null;
    state.oldPDF     = null;
    state.newPDF     = null;
    state.oldPages   = [];
    state.newPages   = [];
    state.comparison = null;
    state.currentPage = 1;
    state.viewMode   = 'text';

    // Reset upload zones
    ['old', 'new'].forEach(side => {
      const zone  = document.getElementById(`zone-${side}`);
      const input = document.getElementById(`file-${side}`);
      const name  = document.getElementById(`${side}-file-name`);
      const icon  = document.getElementById(`zone-${side}-icon`);

      zone.classList.remove('has-file', 'drag-over');
      input.value = '';
      name.textContent = 'No file selected';
      icon.innerHTML = _pdfUploadIcon();
    });

    // Reset compare button
    const btn = document.getElementById('btn-compare');
    btn.disabled = true;
    btn.setAttribute('aria-disabled', 'true');
    btn.classList.remove('ready');

    // Reset processing steps
    STEPS.forEach(id => {
      const el = document.getElementById(id);
      el.classList.remove('step-active', 'step-done');
    });

    // Reset ring
    const fill = document.getElementById('ring-fill');
    if (fill) fill.style.strokeDashoffset = '251.33';

    _showView('view-upload');
  }

  function _pdfUploadIcon() {
    return `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/></svg>`;
  }

  /* ─────────────────────────────────
     Init
  ───────────────────────────────── */

  function init() {
    _setupEvents();
    console.log('%cPDF Comparison Tool loaded ✓', 'color:#6366f1;font-weight:700;font-size:14px;');
  }

  return { init };

})();

// Boot
document.addEventListener('DOMContentLoaded', () => App.init());
