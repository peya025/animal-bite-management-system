import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { waitForPrintImages } from './printReady';

export interface DownloadPdfOptions {
  /** Target element to capture and export as PDF */
  element: HTMLElement;
  /** Output PDF file name */
  filename: string;
  /** Page format (defaults to 'a4' portrait) */
  format?: 'a4' | 'letter' | 'legal';
  /** Page margin in millimetres (defaults to 10mm) */
  marginMm?: number;
  /** Selector for blocks/rows that should not be sliced across page boundaries */
  unbreakableSelector?: string;
}

const PAGE_DIMENSIONS_MM: Record<'a4' | 'letter' | 'legal', { width: number; height: number }> = {
  a4: { width: 210, height: 297 },
  letter: { width: 215.9, height: 279.4 },
  legal: { width: 215.9, height: 355.6 },
};

/**
 * Captures a rendered DOM element into a crisp, multi-page A4 portrait PDF
 * without cutting through table rows or marked sections.
 */
export async function downloadElementAsPdf({
  element,
  filename,
  format = 'a4',
  marginMm = 10,
  unbreakableSelector = '.abtc-print-section, .abtc-print-row, tr',
}: DownloadPdfOptions): Promise<void> {
  const pageSize = PAGE_DIMENSIONS_MM[format];
  const contentWidthMm = pageSize.width - marginMm * 2;
  const contentHeightMm = pageSize.height - marginMm * 2;

  // Clone into an isolated off-screen container sized to the exact printable width
  // so the PDF layout is independent of the user's current viewport or modal scroll width.
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '0';
  host.style.width = `${contentWidthMm}mm`;
  host.style.backgroundColor = '#ffffff';
  host.style.color = '#000000';
  host.style.margin = '0';
  host.style.padding = '0';
  host.style.boxSizing = 'border-box';
  host.style.zIndex = '-1';

  const clone = element.cloneNode(true) as HTMLElement;
  clone.style.width = '100%';
  clone.style.maxWidth = '100%';
  clone.style.margin = '0';
  host.appendChild(clone);
  document.body.appendChild(host);

  try {
    await waitForPrintImages(document);
    // Allow layout & fonts to settle after cloning
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const cloneRect = clone.getBoundingClientRect();
    const totalWidthPx = cloneRect.width || clone.scrollWidth;
    const totalHeightPx = cloneRect.height || clone.scrollHeight;
    const pxPerMm = totalWidthPx / contentWidthMm;
    const pageHeightPx = contentHeightMm * pxPerMm;

    const canvas = await html2canvas(clone, {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: Math.ceil(totalWidthPx),
      onclone: (clonedDoc) => {
        clonedDoc.documentElement.style.background = '#ffffff';
        clonedDoc.body.style.background = '#ffffff';
        clonedDoc.body.style.color = '#000000';
      },
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format,
      compress: true,
    });

    // Fast path: fits cleanly on a single page
    if (totalHeightPx <= pageHeightPx + 2) {
      const renderedHeightMm = (canvas.height / canvas.width) * contentWidthMm;
      pdf.addImage(
        canvas.toDataURL('image/png'),
        'PNG',
        marginMm,
        marginMm,
        contentWidthMm,
        Math.min(renderedHeightMm, contentHeightMm),
      );
      pdf.save(filename);
      return;
    }

    // Multi-page path: compute DOM-aware break points so rows and sections are not sliced
    const blocks = Array.from(clone.querySelectorAll<HTMLElement>(unbreakableSelector)).map((el) => {
      const r = el.getBoundingClientRect();
      return {
        top: r.top - cloneRect.top,
        bottom: r.bottom - cloneRect.top,
      };
    });

    const breakPoints: number[] = [0];
    let currentTop = 0;

    while (currentTop + pageHeightPx < totalHeightPx - 2) {
      const idealBottom = currentTop + pageHeightPx;
      let cutY = idealBottom;

      // Find the earliest unbreakable block that straddles the ideal page boundary
      let earliestCrossingTop = idealBottom;
      for (const block of blocks) {
        if (
          block.top > currentTop + 8 &&
          block.top < idealBottom &&
          block.bottom > idealBottom &&
          block.bottom - block.top < pageHeightPx
        ) {
          if (block.top < earliestCrossingTop) {
            earliestCrossingTop = block.top;
          }
        }
      }

      if (earliestCrossingTop < idealBottom) {
        cutY = earliestCrossingTop;
      }

      // Guard against zero-progress loops
      if (cutY <= currentTop + 1) {
        cutY = idealBottom;
      }

      breakPoints.push(cutY);
      currentTop = cutY;
    }
    breakPoints.push(totalHeightPx);

    const scaleY = canvas.height / totalHeightPx;

    for (let i = 0; i < breakPoints.length - 1; i++) {
      const srcY = Math.max(0, Math.floor(breakPoints[i] * scaleY));
      const srcEndY = Math.min(canvas.height, Math.ceil(breakPoints[i + 1] * scaleY));
      const srcH = srcEndY - srcY;
      if (srcH <= 0) continue;

      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = canvas.width;
      sliceCanvas.height = srcH;
      const ctx = sliceCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        ctx.drawImage(canvas, 0, srcY, canvas.width, srcH, 0, 0, canvas.width, srcH);
      }

      const sliceHeightMm = (srcH / canvas.width) * contentWidthMm;
      if (i > 0) {
        pdf.addPage(format, 'portrait');
      }
      pdf.addImage(
        sliceCanvas.toDataURL('image/png'),
        'PNG',
        marginMm,
        marginMm,
        contentWidthMm,
        sliceHeightMm,
      );
    }

    pdf.save(filename);
  } finally {
    document.body.removeChild(host);
  }
}
