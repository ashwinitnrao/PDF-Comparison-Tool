/**
 * pdf-extractor.js
 * Handles PDF loading and text extraction using PDF.js
 */

const PDFExtractor = (() => {

  // Set the PDF.js worker source
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

  /**
   * Load a PDF from an ArrayBuffer.
   * @param {ArrayBuffer} arrayBuffer
   * @returns {Promise<PDFDocumentProxy>}
   */
  async function loadPDF(arrayBuffer) {
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    return await loadingTask.promise;
  }

  /**
   * Extract text from every page of a PDF.
   * @param {PDFDocumentProxy} pdf
   * @returns {Promise<Array<{pageNum: number, text: string, hasText: boolean}>>}
   */
  async function extractAllPages(pdf) {
    const pages = [];

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();

      // Join all text items — use a space between items, newline between different y-positions
      let lastY = null;
      let textParts = [];

      for (const item of textContent.items) {
        if (!item.str) continue;
        const currentY = item.transform ? item.transform[5] : null;

        if (lastY !== null && currentY !== null && Math.abs(currentY - lastY) > 2) {
          // Different vertical position — treat as a new line
          textParts.push('\n');
        }

        textParts.push(item.str);
        lastY = currentY;
      }

      const text = textParts.join(' ').replace(/ {2,}/g, ' ').trim();
      const hasText = text.length > 0 && text !== ' ';

      pages.push({
        pageNum: i,
        text: hasText ? text : '',
        hasText,
      });
    }

    return pages;
  }

  /**
   * Render a single PDF page to a canvas element.
   * @param {PDFDocumentProxy} pdf
   * @param {number} pageNum  1-indexed
   * @param {HTMLCanvasElement} canvas
   * @param {number} [scale=1.5]
   * @returns {Promise<void>}
   */
  async function renderPageToCanvas(pdf, pageNum, canvas, scale = 1.5) {
    if (pageNum < 1 || pageNum > pdf.numPages) return;

    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale });

    canvas.width  = viewport.width;
    canvas.height = viewport.height;

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;
  }

  /**
   * Read a File object as an ArrayBuffer.
   * @param {File} file
   * @returns {Promise<ArrayBuffer>}
   */
  function readFileAsArrayBuffer(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload  = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to read file: ' + file.name));
      reader.readAsArrayBuffer(file);
    });
  }

  return { loadPDF, extractAllPages, renderPageToCanvas, readFileAsArrayBuffer };
})();
