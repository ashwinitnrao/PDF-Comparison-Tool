/**
 * report.js
 * Generates a self-contained HTML comparison report and triggers a download.
 */

const Report = (() => {

  /**
   * Generate and download the comparison report.
   * @param {Object} comparison - full comparison result from Comparator.compare()
   * @param {Object} meta       - { oldName, newName, timestamp }
   */
  function download(comparison, meta) {
    const html = _buildHTML(comparison, meta);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url  = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href     = url;
    a.download = 'pdf-comparison-report.html';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  /* ────────────────────────────────
     HTML builder (self-contained)
  ──────────────────────────────── */

  function _buildHTML(comparison, meta) {
    const { summary, pages } = comparison;
    const { oldName, newName, timestamp } = meta;

    // Similarity ring colour
    const ringColor = summary.overallSimilarity >= 85 ? '#22c55e'
                    : summary.overallSimilarity >= 50 ? '#f59e0b'
                    : '#ef4444';

    // Page rows HTML
    let pageRowsHTML = '';
    pages.forEach(p => {
      const badgeStyle = p.similarity === 100
        ? 'background:#052e16;color:#4ade80;border:1px solid #166534;'
        : p.similarity >= 60
          ? 'background:#1c1400;color:#fbbf24;border:1px solid #92400e;'
          : 'background:#1c0505;color:#f87171;border:1px solid #7f1d1d;';

      const badgeText = p.similarity === 100 ? 'Identical'
                      : p.similarity >= 60    ? 'Changed'
                      : 'Major diff';

      pageRowsHTML += `
        <tr>
          <td>${p.pageNum}</td>
          <td>${p.similarity}%</td>
          <td style="color:#4ade80;">${p.stats.added}</td>
          <td style="color:#f87171;">${p.stats.removed}</td>
          <td style="color:#fbbf24;">${p.stats.modified}</td>
          <td><span style="padding:3px 12px;border-radius:99px;font-size:0.7rem;font-weight:700;${badgeStyle}">${badgeText}</span></td>
        </tr>`;
    });

    // Diff detail sections
    let diffSectionsHTML = '';
    pages.forEach(p => {
      const oldDiff = Renderer.buildOldHTML(p.diffs);
      const newDiff = Renderer.buildNewHTML(p.diffs);

      diffSectionsHTML += `
        <div class="diff-section">
          <div class="diff-section-header">
            Page ${p.pageNum}
            <span class="page-sim-chip">${p.similarity}% similar</span>
            <span style="margin-left:auto;font-size:0.78rem;color:#64748b;">
              +${p.stats.added} added &nbsp; −${p.stats.removed} removed &nbsp; ~${p.stats.modified} modified
            </span>
          </div>
          <div class="diff-panels">
            <div class="diff-col">
              <div class="diff-col-header old-header">Version 1 — Old PDF</div>
              <div class="diff-text">${oldDiff}</div>
            </div>
            <div class="diff-col">
              <div class="diff-col-header new-header">Version 2 — New PDF</div>
              <div class="diff-text">${newDiff}</div>
            </div>
          </div>
        </div>`;
    });

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<title>PDF Comparison Report</title>
<style>
  *, *::before, *::after { margin:0; padding:0; box-sizing:border-box; }
  body { font-family: system-ui, -apple-system, sans-serif; background:#04080f; color:#e2e8f0; min-height:100vh; -webkit-font-smoothing:antialiased; }
  a { color:#818cf8; }

  /* ── Layout ── */
  .container { max-width:1200px; margin:0 auto; padding:40px 24px; }

  /* ── Header ── */
  .report-header { text-align:center; padding:48px 24px; border-bottom:1px solid rgba(99,102,241,0.15); margin-bottom:40px; }
  .report-badge { display:inline-block; padding:4px 14px; background:rgba(99,102,241,0.1); border:1px solid rgba(99,102,241,0.25); border-radius:99px; font-size:0.72rem; font-weight:700; text-transform:uppercase; letter-spacing:0.6px; color:#a5b4fc; margin-bottom:20px; }
  .report-title { font-size:2.2rem; font-weight:800; letter-spacing:-1.5px; background:linear-gradient(135deg,#818cf8,#a78bfa); -webkit-background-clip:text; -webkit-text-fill-color:transparent; background-clip:text; margin-bottom:8px; }
  .report-meta { font-size:0.85rem; color:#64748b; line-height:1.8; }

  /* ── Summary cards ── */
  .summary-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:14px; margin-bottom:40px; }
  .sum-card { background:rgba(12,18,40,0.8); border:1px solid rgba(99,102,241,0.12); border-radius:14px; padding:20px; text-align:center; }
  .sum-card .num { font-size:2rem; font-weight:800; letter-spacing:-1.5px; line-height:1; margin-bottom:4px; }
  .sum-card .lbl { font-size:0.7rem; font-weight:600; text-transform:uppercase; letter-spacing:0.5px; color:#64748b; }
  .sim-num { color:${ringColor}; }
  .add-num { color:#4ade80; }
  .rem-num { color:#f87171; }
  .mod-num { color:#fbbf24; }
  .pg-num  { color:#818cf8; }

  /* ── Section titles ── */
  .section-title { font-size:0.8rem; font-weight:700; text-transform:uppercase; letter-spacing:0.6px; color:#475569; margin-bottom:16px; display:flex; align-items:center; gap:8px; }
  .section-title::after { content:''; flex:1; height:1px; background:rgba(99,102,241,0.1); }

  /* ── Page table ── */
  .table-wrap { overflow-x:auto; border:1px solid rgba(99,102,241,0.10); border-radius:14px; margin-bottom:40px; }
  table { width:100%; border-collapse:collapse; font-size:0.84rem; }
  thead th { padding:10px 18px; text-align:left; font-size:0.7rem; font-weight:700; text-transform:uppercase; letter-spacing:0.5px; color:#64748b; background:#07101f; border-bottom:1px solid rgba(99,102,241,0.10); white-space:nowrap; }
  tbody td { padding:10px 18px; color:#94a3b8; border-bottom:1px solid rgba(99,102,241,0.04); white-space:nowrap; }
  tbody tr:last-child td { border-bottom:none; }
  tbody tr:hover td { background:rgba(99,102,241,0.05); }

  /* ── Diff sections ── */
  .diff-section { background:rgba(10,16,32,0.7); border:1px solid rgba(99,102,241,0.10); border-radius:14px; margin-bottom:20px; overflow:hidden; }
  .diff-section-header { display:flex; align-items:center; gap:12px; padding:14px 20px; background:#07101f; border-bottom:1px solid rgba(99,102,241,0.10); font-size:0.875rem; font-weight:600; color:#cbd5e1; }
  .page-sim-chip { padding:2px 10px; background:rgba(99,102,241,0.1); border:1px solid rgba(99,102,241,0.2); border-radius:99px; font-size:0.7rem; color:#818cf8; font-weight:600; }
  .diff-panels { display:grid; grid-template-columns:1fr 1fr; }
  .diff-col { overflow:hidden; }
  .diff-col:first-child { border-right:1px solid rgba(99,102,241,0.08); }
  .diff-col-header { padding:8px 18px; font-size:0.68rem; font-weight:700; text-transform:uppercase; letter-spacing:0.5px; }
  .old-header { background:rgba(239,68,68,0.06); color:#f87171; }
  .new-header { background:rgba(34,197,94,0.06); color:#4ade80; }
  .diff-text { padding:16px 18px; font-size:0.8rem; line-height:1.85; font-family:ui-monospace,Consolas,monospace; color:#94a3b8; white-space:pre-wrap; word-break:break-word; }

  /* ── Diff spans ── */
  .diff-added    { background:rgba(34,197,94,0.13); color:#4ade80; border-radius:3px; padding:1px 3px; border-bottom:2px solid #22c55e; }
  .diff-removed  { background:rgba(239,68,68,0.13); color:#f87171; border-radius:3px; padding:1px 3px; border-bottom:2px solid #ef4444; text-decoration:line-through; }
  .diff-modified { background:rgba(245,158,11,0.13); color:#fbbf24; border-radius:3px; padding:1px 3px; border-bottom:2px solid #f59e0b; }
  .diff-equal    { color:#64748b; }

  /* ── Legend ── */
  .legend { display:flex; gap:20px; flex-wrap:wrap; padding:14px 20px; background:rgba(10,16,32,0.5); border:1px solid rgba(99,102,241,0.08); border-radius:10px; margin-bottom:32px; }
  .legend-item { display:flex; align-items:center; gap:8px; font-size:0.8rem; color:#64748b; }
  .ldot { width:10px; height:10px; border-radius:3px; flex-shrink:0; }

  /* ── Footer ── */
  .report-footer { text-align:center; padding:32px; border-top:1px solid rgba(99,102,241,0.08); margin-top:40px; color:#475569; font-size:0.8rem; }

  @media (max-width:680px) {
    .diff-panels { grid-template-columns:1fr; }
    .diff-col:first-child { border-right:none; border-bottom:1px solid rgba(99,102,241,0.08); }
    .report-title { font-size:1.6rem; }
  }
</style>
</head>
<body>
<div class="container">

  <!-- Header -->
  <div class="report-header">
    <div class="report-badge">PDF Comparison Report</div>
    <h1 class="report-title">Comparison Results</h1>
    <div class="report-meta">
      <strong style="color:#cbd5e1;">Old PDF:</strong> ${_esc(oldName)}<br/>
      <strong style="color:#cbd5e1;">New PDF:</strong> ${_esc(newName)}<br/>
      Generated on ${timestamp}
    </div>
  </div>

  <!-- Summary -->
  <p class="section-title">Summary</p>
  <div class="summary-grid">
    <div class="sum-card">
      <div class="num sim-num">${summary.overallSimilarity}%</div>
      <div class="lbl">Similarity</div>
    </div>
    <div class="sum-card">
      <div class="num add-num">${summary.totalAdded}</div>
      <div class="lbl">Added</div>
    </div>
    <div class="sum-card">
      <div class="num rem-num">${summary.totalRemoved}</div>
      <div class="lbl">Removed</div>
    </div>
    <div class="sum-card">
      <div class="num mod-num">${summary.totalModified}</div>
      <div class="lbl">Modified</div>
    </div>
    <div class="sum-card">
      <div class="num pg-num">${summary.totalPages}</div>
      <div class="lbl">Total Pages</div>
    </div>
    <div class="sum-card">
      <div class="num" style="color:#94a3b8;">${summary.oldPageCount}</div>
      <div class="lbl">Old PDF Pages</div>
    </div>
    <div class="sum-card">
      <div class="num" style="color:#94a3b8;">${summary.newPageCount}</div>
      <div class="lbl">New PDF Pages</div>
    </div>
  </div>

  <!-- Colour legend -->
  <div class="legend">
    <div class="legend-item"><div class="ldot" style="background:#22c55e;"></div> Added content</div>
    <div class="legend-item"><div class="ldot" style="background:#ef4444;"></div> Removed content</div>
    <div class="legend-item"><div class="ldot" style="background:#f59e0b;"></div> Modified content</div>
    <div class="legend-item"><div class="ldot" style="background:#475569;"></div> Unchanged</div>
  </div>

  <!-- Page breakdown table -->
  <p class="section-title">Page-by-Page Breakdown</p>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>Page</th><th>Similarity</th><th>Added</th><th>Removed</th><th>Modified</th><th>Status</th>
        </tr>
      </thead>
      <tbody>${pageRowsHTML}</tbody>
    </table>
  </div>

  <!-- Diff details -->
  <p class="section-title">Detailed Differences</p>
  ${diffSectionsHTML}

  <div class="report-footer">
    Generated by <strong style="color:#818cf8;">PDF Comparison Tool</strong> &mdash; ${timestamp}
  </div>

</div>
</body>
</html>`;
  }

  /* Small escape helper (mirrors renderer.js) */
  function _esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  return { download };

})();
