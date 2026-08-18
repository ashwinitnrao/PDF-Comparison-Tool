/**
 * comparator.js
 * Core diff engine — uses diff-match-patch to compare PDF page text.
 */

const Comparator = (() => {

  /**
   * Compare two arrays of extracted pages.
   * @param {Array<{pageNum,text}>} oldPages
   * @param {Array<{pageNum,text}>} newPages
   * @returns {ComparisonResult}
   */
  function compare(oldPages, newPages) {
    const dmp = new diff_match_patch();
    const maxPages = Math.max(oldPages.length, newPages.length);

    let totalEqualChars  = 0;
    let totalInsertChars = 0;
    let totalDeleteChars = 0;
    let totalAdded       = 0;
    let totalRemoved     = 0;
    let totalModified    = 0;

    const pageResults = [];

    for (let i = 0; i < maxPages; i++) {
      const oldText = (oldPages[i] && oldPages[i].text) ? oldPages[i].text : '';
      const newText = (newPages[i] && newPages[i].text) ? newPages[i].text : '';

      const diffs = dmp.diff_main(oldText, newText);
      dmp.diff_cleanupSemantic(diffs);

      const stats = _computeStats(diffs);

      totalEqualChars  += stats.equalChars;
      totalInsertChars += stats.insertChars;
      totalDeleteChars += stats.deleteChars;
      totalAdded       += stats.added;
      totalRemoved     += stats.removed;
      totalModified    += stats.modified;

      // Page-level: exists in old? in new?
      const inOld = i < oldPages.length;
      const inNew = i < newPages.length;

      pageResults.push({
        pageNum:    i + 1,
        diffs,
        stats,
        similarity: stats.similarity,
        inOld,
        inNew,
        oldText,
        newText,
      });
    }

    // Overall similarity: equal / (equal + max(insert, delete))
    const totalChars = totalEqualChars + totalInsertChars + totalDeleteChars;
    const overallSimilarity = totalChars > 0
      ? Math.round((totalEqualChars / totalChars) * 100)
      : 100;

    return {
      pages: pageResults,
      summary: {
        totalPages:        maxPages,
        oldPageCount:      oldPages.length,
        newPageCount:      newPages.length,
        overallSimilarity,
        totalAdded,
        totalRemoved,
        totalModified,
      },
    };
  }

  /**
   * Compute statistics from a diff array.
   * Pairs of [-1, text] immediately followed by [+1, text] are counted as "modified".
   * @param {Array} diffs
   * @returns {Object}
   */
  function _computeStats(diffs) {
    let equalChars  = 0;
    let insertChars = 0;
    let deleteChars = 0;
    let added       = 0;
    let removed     = 0;
    let modified    = 0;

    let i = 0;
    while (i < diffs.length) {
      const [op, text] = diffs[i];

      if (op === 0) {
        equalChars += text.length;
        i++;

      } else if (op === -1 && i + 1 < diffs.length && diffs[i + 1][0] === 1) {
        // Modification: delete immediately followed by insert
        deleteChars += text.length;
        insertChars += diffs[i + 1][1].length;
        modified++;
        i += 2;

      } else if (op === -1) {
        deleteChars += text.length;
        removed++;
        i++;

      } else {
        // op === 1  (pure insertion not paired with delete)
        insertChars += text.length;
        added++;
        i++;
      }
    }

    const totalChars = equalChars + insertChars + deleteChars;
    const similarity = totalChars > 0
      ? Math.round((equalChars / totalChars) * 100)
      : (insertChars === 0 && deleteChars === 0 ? 100 : 0);

    return { equalChars, insertChars, deleteChars, totalChars, similarity, added, removed, modified };
  }

  return { compare };
})();
