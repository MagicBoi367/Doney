import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';

export interface ExportElementToPdfOptions {
  element: HTMLElement;
  filename: string;
}

export function sanitizePdfFilename(raw: string, fallback = 'bang_diem_luu_tru'): string {
  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const base = normalized || fallback;
  return base.endsWith('.pdf') ? base : `${base}.pdf`;
}

export async function exportElementToPdf({
  element,
  filename,
}: ExportElementToPdfOptions): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font readiness failures and proceed with available system fonts.
    }
  }

  const rootRect = element.getBoundingClientRect();
  const elementWidth = Math.max(1, rootRect.width || element.scrollWidth);
  const elementHeight = Math.max(1, rootRect.height || element.scrollHeight);

  const protectedBlocks: Array<{ top: number; bottom: number }> = [];
  const blockNodes = element.querySelectorAll('tr, .break-inside-avoid');
  blockNodes.forEach((node) => {
    const rect = node.getBoundingClientRect();
    const top = rect.top - rootRect.top;
    const bottom = rect.bottom - rootRect.top;
    if (bottom > top && bottom > 0 && top < elementHeight) {
      protectedBlocks.push({ top: Math.max(0, top), bottom: Math.min(elementHeight, bottom) });
    }
  });

  const canvas = await html2canvas(element, {
    scale: 2,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
    windowWidth: Math.max(element.scrollWidth, 960),
    onclone: (clonedDoc) => {
      clonedDoc.documentElement.classList.remove('dark');
    },
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidthMm = pdf.internal.pageSize.getWidth();
  const pageHeightMm = pdf.internal.pageSize.getHeight();
  const marginMm = 10;
  const contentWidthMm = pageWidthMm - marginMm * 2;
  const contentHeightMm = pageHeightMm - marginMm * 2;

  const scaleY = canvas.height / elementHeight;
  const pageHeightCanvasPx = Math.floor((contentHeightMm / contentWidthMm) * canvas.width);

  let currentY = 0;
  let pageIndex = 0;

  while (currentY < canvas.height) {
    const targetEnd = currentY + pageHeightCanvasPx;
    let breakY = Math.min(canvas.height, targetEnd);

    if (targetEnd < canvas.height) {
      for (const block of protectedBlocks) {
        const blockTopPx = block.top * scaleY;
        const blockBottomPx = block.bottom * scaleY;
        if (blockTopPx < targetEnd && blockBottomPx > targetEnd && blockTopPx > currentY + 40) {
          const candidate = Math.floor(blockTopPx) - 4;
          if (candidate > currentY && candidate < breakY) {
            breakY = candidate;
          }
        }
      }
    }

    const sliceHeight = Math.max(1, breakY - currentY);
    const sliceCanvas = document.createElement('canvas');
    sliceCanvas.width = canvas.width;
    sliceCanvas.height = sliceHeight;
    const ctx = sliceCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      ctx.drawImage(
        canvas,
        0,
        currentY,
        canvas.width,
        sliceHeight,
        0,
        0,
        canvas.width,
        sliceHeight,
      );
    }

    const imgData = sliceCanvas.toDataURL('image/png');
    const sliceHeightMm = (sliceHeight / canvas.width) * contentWidthMm;

    if (pageIndex > 0) {
      pdf.addPage();
    }
    pdf.addImage(
      imgData,
      'PNG',
      marginMm,
      marginMm,
      contentWidthMm,
      sliceHeightMm,
      undefined,
      'FAST',
    );

    currentY = breakY;
    pageIndex += 1;
  }

  pdf.save(sanitizePdfFilename(filename));
}
