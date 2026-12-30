import React, { useState } from 'react';
import { Sliders, Clipboard, Printer, RefreshCw, AlertTriangle, CheckCircle2, Check, Download, ChevronDown, ChevronUp, Lock, Unlock, HelpCircle } from 'lucide-react';
import { jsPDF } from 'jspdf';
import { Currency, DistributionSummary, Functionary, PayoutAllocation } from '../types';
import { formatCurrency, generateShareableSummary, formatDateDDMMYYYY } from '../utils';

interface DistributionReportProps {
  selectedCurrency: Currency;
  functionaries: Functionary[];
  summary: DistributionSummary;
  isUnlimited: boolean;
  manualOverrides: Record<string, PayoutAllocation | null>;
  onUpdateOverride: (id: string, override: PayoutAllocation | null) => void;
  onClearOverrides: () => void;
  isEquivalentMode: boolean;
  ensureAllDenominations?: boolean;
}

export default function DistributionReport({
  selectedCurrency,
  functionaries,
  summary,
  isUnlimited,
  manualOverrides,
  onUpdateOverride,
  onClearOverrides,
  isEquivalentMode,
  ensureAllDenominations = true,
}: DistributionReportProps) {
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [pdfProgress, setPdfProgress] = useState('');

  const denominations = selectedCurrency.denominations;

  const handleDownloadPDF = async () => {
    try {
      setIsGeneratingPDF(true);
      setPdfProgress('Generating...');

      const pdfSym = selectedCurrency.symbol === '₹' ? 'Rs.' : (selectedCurrency.symbol.charCodeAt(0) > 127 ? selectedCurrency.code + ' ' : selectedCurrency.symbol);
      const formatPdfCurrency = (amt: number) => {
        return formatCurrency(amt, selectedCurrency.symbol).replace(selectedCurrency.symbol, pdfSym);
      };

      /**
       * Strict text wrapper for jsPDF: guarantees words exceeding maxWidth
       * are safely split across characters so text NEVER bleeds outside cell boundaries.
       */
      const wrapTextStrict = (docRef: jsPDF, text: string, maxWidth: number): string[] => {
        if (!text) return [];
        const paragraphs = String(text).split('\n');
        const resultLines: string[] = [];

        for (const para of paragraphs) {
          if (!para.trim()) {
            resultLines.push('');
            continue;
          }
          const words = para.split(/\s+/);
          const safeWords: string[] = [];

          for (const word of words) {
            if (!word) continue;
            if (docRef.getTextWidth(word) <= maxWidth) {
              safeWords.push(word);
            } else {
              // Word is wider than cell - break by characters
              let currentChunk = '';
              for (let i = 0; i < word.length; i++) {
                const char = word[i];
                if (docRef.getTextWidth(currentChunk + char) <= maxWidth) {
                  currentChunk += char;
                } else {
                  if (currentChunk) safeWords.push(currentChunk);
                  currentChunk = char;
                }
              }
              if (currentChunk) safeWords.push(currentChunk);
            }
          }

          const safeText = safeWords.join(' ');
          const splitLines = docRef.splitTextToSize(safeText, maxWidth);
          if (Array.isArray(splitLines)) {
            resultLines.push(...splitLines);
          } else {
            resultLines.push(String(splitLines));
          }
        }

        return resultLines;
      };

      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      let pageNum = 1;
      let currY = 20;

      // Table column boundaries (total width = 180mm, from X=15 to X=195)
      const colX = {
        staff: 15,
        staffWidth: 42,
        pensions: 57,
        pensionsWidth: 15,
        target: 72,
        targetWidth: 25,
        allocated: 97,
        allocatedWidth: 25,
        breakdown: 122,
        breakdownWidth: 73,
        tableWidth: 180,
      };

      // Header Helper for Schedule
      const drawScheduleHeader = (page: number) => {
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(15);
        doc.setTextColor(0, 0, 0);
        doc.text('DETAILED STAFF PAYOUT SCHEDULE', 15, currY);
        
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(70, 70, 70);
        doc.text(`Report Generated: ${formatDateDDMMYYYY()}`, 15, currY + 5.5);
        doc.text(`Allocation Mode: ${isEquivalentMode ? 'Equivalent Division' : 'Greedy Division'}${ensureAllDenominations ? ' • Variety Mode' : ''}`, 15, currY + 10.5);
        
        if (page > 1) {
          doc.setFont('Helvetica', 'bold');
          doc.text(`Page ${page}`, 195, currY, { align: 'right' });
        }
        
        // horizontal line below header
        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.4);
        doc.line(15, currY + 14, 195, currY + 14);
        
        currY += 20;
      };

      const drawTableHeader = () => {
        // Draw header background and strict table perimeter
        doc.setFillColor(241, 245, 249);
        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.35);
        doc.rect(colX.staff, currY, colX.tableWidth, 8, 'FD');

        // Draw vertical cell dividers for header
        doc.line(colX.pensions, currY, colX.pensions, currY + 8);
        doc.line(colX.target, currY, colX.target, currY + 8);
        doc.line(colX.allocated, currY, colX.allocated, currY + 8);
        doc.line(colX.breakdown, currY, colX.breakdown, currY + 8);

        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(0, 0, 0);
        
        // Strict horizontal and vertical text orientation inside header cells
        doc.text('STAFF / FUNCTIONARY', colX.staff + 2.5, currY + 5.2);
        doc.text('PENSIONS', colX.pensions + colX.pensionsWidth / 2, currY + 5.2, { align: 'center' });
        doc.text('TARGET SHARE', colX.target + colX.targetWidth - 2.5, currY + 5.2, { align: 'right' });
        doc.text('ALLOCATED AMT', colX.allocated + colX.allocatedWidth - 2.5, currY + 5.2, { align: 'right' });
        doc.text('DENOMINATION BREAKDOWN', colX.breakdown + 2.5, currY + 5.2);
        
        currY += 8;
      };

      const activeFunctionaries = functionaries.filter(f => f.amount > 0);

      drawScheduleHeader(pageNum);
      drawTableHeader();

      activeFunctionaries.forEach((f) => {
        const alloc = summary.allocations[f.id];
        if (!alloc) return;
        
        const activeDenoms = denominations.filter(denom => (alloc.notes[denom] || 0) > 0);
        const breakdownStr = activeDenoms.length > 0 
          ? activeDenoms.map(denom => {
              const count = alloc.notes[denom] || 0;
              return `${pdfSym}${denom}×${count} = ${formatPdfCurrency(count * denom)}`;
            }).join(' , ')
          : 'None';
        
        // Strict word wrap with cell boundary enforcement (measure with matching font metrics)
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(8);
        const wrappedName = wrapTextStrict(doc, f.name || 'Unnamed', colX.staffWidth - 5);
        doc.setFont('Helvetica', 'oblique');
        doc.setFontSize(7);
        const wrappedNotes = f.notes ? wrapTextStrict(doc, 'Note: ' + f.notes, colX.staffWidth - 5) : [];
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(7.5);
        const wrappedBreakdown = wrapTextStrict(doc, breakdownStr, colX.breakdownWidth - 5);

        const col1Lines = wrappedName.length + (wrappedNotes.length > 0 ? wrappedNotes.length : 0);
        const col5Lines = wrappedBreakdown.length;
        const maxLines = Math.max(col1Lines, col5Lines, 1);
        const rowHeight = Math.max(8.0, maxLines * 4.0 + 3.0);
        
        // Page boundary check: ensure whole row fits within printable page bounds (A4 height = 297mm)
        if (currY + rowHeight > 268) {
          doc.addPage();
          pageNum++;
          currY = 20;
          drawScheduleHeader(pageNum);
          drawTableHeader();
        }
        
        // Draw strict row boundary box and vertical cell divider lines
        doc.setDrawColor(200, 205, 215);
        doc.setLineWidth(0.2);
        doc.rect(colX.staff, currY, colX.tableWidth, rowHeight);
        
        doc.line(colX.pensions, currY, colX.pensions, currY + rowHeight);
        doc.line(colX.target, currY, colX.target, currY + rowHeight);
        doc.line(colX.allocated, currY, colX.allocated, currY + rowHeight);
        doc.line(colX.breakdown, currY, colX.breakdown, currY + rowHeight);

        // Vertical centering reference for single-line numeric cells
        const midY = currY + (rowHeight / 2) + 1.2;

        // Col 1: Staff Name & Notes (Left-aligned, line-by-line wrapping)
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(0, 0, 0);
        let staffLineY = currY + 4.5;
        wrappedName.forEach((line: string) => {
          doc.text(line, colX.staff + 2.5, staffLineY);
          staffLineY += 3.8;
        });
        if (wrappedNotes.length > 0) {
          doc.setFont('Helvetica', 'oblique');
          doc.setFontSize(7);
          doc.setTextColor(110, 110, 110);
          wrappedNotes.forEach((line: string) => {
            doc.text(line, colX.staff + 2.5, staffLineY);
            staffLineY += 3.5;
          });
        }
        
        // Col 2: Pensions (Centered horizontally and vertically)
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(0, 0, 0);
        doc.text(String(f.pensions || 1), colX.pensions + colX.pensionsWidth / 2, midY, { align: 'center' });
        
        // Col 3: Target Share (Right-aligned horizontally, centered vertically)
        doc.text(formatPdfCurrency(f.amount), colX.target + colX.targetWidth - 2.5, midY, { align: 'right' });
        
        // Col 4: Allocated Amt (Right-aligned horizontally, centered vertically)
        doc.setFont('Helvetica', 'bold');
        doc.text(formatPdfCurrency(alloc.allocatedAmount), colX.allocated + colX.allocatedWidth - 2.5, midY, { align: 'right' });
        
        // Col 5: Denomination Breakdown (Left-aligned, line-by-line wrapping)
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(7.5);
        let bdLineY = currY + 4.5;
        wrappedBreakdown.forEach((line: string) => {
          doc.text(line, colX.breakdown + 2.5, bdLineY);
          bdLineY += 3.8;
        });
        
        currY += rowHeight;
      });

      // Total row
      const totalAllocated = activeFunctionaries.reduce((sum, f) => {
        const alloc = summary.allocations[f.id];
        return sum + (alloc ? alloc.allocatedAmount : 0);
      }, 0);

      // Page boundary check for summary rows
      if (currY + 16 > 268) {
        doc.addPage();
        pageNum++;
        currY = 20;
        drawScheduleHeader(pageNum);
      }

      // Draw strict total row box matching table boundaries
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.35);
      doc.rect(colX.staff, currY, colX.tableWidth, 8, 'FD');
      doc.line(colX.allocated, currY, colX.allocated, currY + 8);
      doc.line(colX.breakdown, currY, colX.breakdown, currY + 8);

      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(0, 0, 0);
      doc.text('TOTAL PAYOUT FULFILLED:', colX.staff + 2.5, currY + 5.2);
      doc.text(formatPdfCurrency(totalAllocated), colX.allocated + colX.allocatedWidth - 2.5, currY + 5.2, { align: 'right' });
      doc.setFont('Helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(70, 70, 70);
      doc.text(`${activeFunctionaries.length} Active Staff Members`, colX.breakdown + 2.5, currY + 5.2);
      doc.setTextColor(0, 0, 0);

      currY += 8;

      if (!isUnlimited && summary.unallocatedCash > 0) {
        currY += 3;
        const leftoverParts = denominations
          .filter(denom => (summary.leftoverNotes[denom] || 0) > 0)
          .map(denom => {
            const count = summary.leftoverNotes[denom] || 0;
            return `${pdfSym}${denom}×${count} = ${formatPdfCurrency(count * denom)}`;
          });

        const leftoverDetails = `Denominations in drawer: ${leftoverParts.join(', ')}`;
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(7);
        const wrappedLeftover = wrapTextStrict(doc, leftoverDetails, colX.breakdownWidth - 5);
        const leftoverHeight = Math.max(8, wrappedLeftover.length * 3.8 + 2.5);

        if (currY + leftoverHeight > 268) {
          doc.addPage();
          pageNum++;
          currY = 20;
          drawScheduleHeader(pageNum);
        }

        doc.setFillColor(254, 252, 246);
        doc.setDrawColor(180, 130, 50);
        doc.setLineWidth(0.3);
        doc.rect(colX.staff, currY, colX.tableWidth, leftoverHeight, 'FD');
        doc.line(colX.allocated, currY, colX.allocated, currY + leftoverHeight);
        doc.line(colX.breakdown, currY, colX.breakdown, currY + leftoverHeight);

        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(150, 75, 0);
        doc.text('LEFTOVER IN DRAWER:', colX.staff + 2.5, currY + 5);
        doc.text(formatPdfCurrency(summary.unallocatedCash), colX.allocated + colX.allocatedWidth - 2.5, currY + 5, { align: 'right' });

        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(110, 65, 0);
        wrappedLeftover.forEach((line: string, idx: number) => {
          doc.text(line, colX.breakdown + 2.5, currY + 4.5 + (idx * 3.5));
        });
        doc.setTextColor(0, 0, 0);

        currY += leftoverHeight + 4;
      }

      // Slips rendering helper: STRICT TABLE BOUNDARIES & CRISP CELL ORIENTATION
      const drawReceiptSlip = (f: Functionary, globalIndex: number, startY: number) => {
        const alloc = summary.allocations[f.id];
        if (!alloc) return;
        
        const slipHeight = 83;
        const startX = 15;
        const width = 180;
        
        // 1. Slip Perimeter Boundary (dashed border for cutting guidance)
        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.3);
        doc.setLineDashPattern([2, 1.5], 0);
        doc.rect(startX, startY, width, slipHeight);
        doc.setLineDashPattern([], 0);
        
        // 2. Slip Header Band (startY + 2.5 to startY + 13.5)
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(0, 0, 0);
        doc.text('CASH PAYOUT RECEIPT', startX + 4, startY + 6.5);
        
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(80, 80, 80);
        doc.text(`Slip #${globalIndex + 1}  •  ${formatDateDDMMYYYY()}`, startX + 4, startY + 10.5);
        
        // Amount Paid Highlighted Badge Box with strict boundaries
        doc.setFillColor(245, 247, 250);
        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.25);
        doc.rect(startX + 115, startY + 2.5, 61, 10, 'FD');
        
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(90, 100, 115);
        doc.text('AMOUNT PAID', startX + 118, startY + 6.0);
        
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(0, 0, 0);
        doc.text(formatPdfCurrency(alloc.allocatedAmount), startX + 173, startY + 9.5, { align: 'right' });
        
        // Horizontal divider separating header from tables
        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.3);
        doc.line(startX + 4, startY + 14, startX + width - 4, startY + 14);
        
        // 3. STRICT FUNCTIONARY DETAILS TABLE (startY + 15.5 to startY + 29.5, height 14mm)
        // Table Width: 172mm (startX + 4 = 19mm to startX + 176 = 191mm)
        // Col A: 19 to 111 (92mm) -> Paid To
        // Col B: 111 to 149 (38mm) -> No of Pensions
        // Col C: 149 to 191 (42mm) -> Target Share
        const tblX = startX + 4;
        const tblW = width - 8; // 172mm
        const divB = tblX + 92; // 111mm
        const divC = divB + 38; // 149mm
        
        // Header Row (height 4.5mm)
        doc.setFillColor(241, 245, 249);
        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.25);
        doc.rect(tblX, startY + 15.5, tblW, 4.5, 'FD');
        doc.line(divB, startY + 15.5, divB, startY + 20);
        doc.line(divC, startY + 15.5, divC, startY + 20);
        
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(0, 0, 0);
        doc.text('PAID TO (FUNCTIONARY)', tblX + 2.5, startY + 18.7);
        doc.text('NO OF PENSIONS', divB + 19, startY + 18.7, { align: 'center' });
        doc.text('TARGET SHARE', tblX + tblW - 2.5, startY + 18.7, { align: 'right' });
        
        // Value Row (height 9.5mm)
        doc.rect(tblX, startY + 20, tblW, 9.5);
        doc.line(divB, startY + 20, divB, startY + 29.5);
        doc.line(divC, startY + 20, divC, startY + 29.5);
        
        // Col A: Wrapped Name & Notes
        const wrappedSlipName = wrapTextStrict(doc, f.name || 'Unnamed', 87);
        const wrappedSlipNotes = f.notes ? wrapTextStrict(doc, '(' + f.notes + ')', 87) : [];
        
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(0, 0, 0);
        if (wrappedSlipName.length === 1 && wrappedSlipNotes.length === 0) {
          doc.text(wrappedSlipName[0], tblX + 2.5, startY + 26);
        } else {
          doc.text(wrappedSlipName[0], tblX + 2.5, startY + 24.2);
          if (wrappedSlipName.length > 1) {
            doc.text(wrappedSlipName[1], tblX + 2.5, startY + 27.8);
          } else if (wrappedSlipNotes.length > 0) {
            doc.setFont('Helvetica', 'oblique');
            doc.setFontSize(6.5);
            doc.setTextColor(90, 90, 90);
            doc.text(wrappedSlipNotes[0], tblX + 2.5, startY + 27.8);
          }
        }
        
        // Col B: Pensions Count (Centered)
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(0, 0, 0);
        doc.text(String(f.pensions || 1), divB + 19, startY + 26, { align: 'center' });
        
        // Col C: Target Share (Right-aligned)
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(8);
        doc.text(formatPdfCurrency(f.amount), tblX + tblW - 2.5, startY + 26, { align: 'right' });
        
        // 4. STRICT DENOMINATION BREAKDOWN TABLE (startY + 31 to startY + 47.5, height 16.5mm)
        // Header
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.25);
        doc.rect(tblX, startY + 31, tblW, 4.5, 'FD');
        
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(0, 0, 0);
        doc.text('DENOMINATION BREAKDOWN (CASH HANDOVER)', tblX + 2.5, startY + 34.2);
        
        // Content cell with strict boundary
        doc.rect(tblX, startY + 35.5, tblW, 12);
        
        const activeDenoms = denominations.filter(denom => (alloc.notes[denom] || 0) > 0);
        const breakdownParts = activeDenoms.map(denom => {
          const count = alloc.notes[denom] || 0;
          return `${pdfSym}${denom} × ${count} = ${formatPdfCurrency(count * denom)}`;
        });
        const breakdownFullStr = breakdownParts.length > 0 ? breakdownParts.join('   •   ') : 'None';
        const wrappedBreakdownBox = wrapTextStrict(doc, breakdownFullStr, tblW - 6);
        
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(0, 0, 0);
        if (wrappedBreakdownBox.length === 1) {
          doc.text(wrappedBreakdownBox[0], tblX + 2.5, startY + 42.5);
        } else {
          wrappedBreakdownBox.slice(0, 2).forEach((line, lIdx) => {
            doc.text(line, tblX + 2.5, startY + 40.0 + (lIdx * 4.2));
          });
        }
        
        // 5. STRICT RETURN & RECONCILIATION TABLE (startY + 49 to startY + 57.5, height 8.5mm)
        doc.rect(tblX, startY + 49, tblW, 8.5);
        doc.line(tblX + 86, startY + 49, tblX + 86, startY + 57.5);
        
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(0, 0, 0);
        doc.text('Undisbursed Pensions:  [          ]', tblX + 3, startY + 54.5);
        doc.text('Cash Returned Amount:  [                            ]', tblX + 89, startY + 54.5);
        
        // 6. STRICT SIGNATURE TABLE (startY + 59 to startY + 79, height 20mm)
        doc.rect(tblX, startY + 59, tblW, 20);
        doc.line(tblX + 86, startY + 59, tblX + 86, startY + 79);
        
        // Left signature box: Authorized Signatory
        doc.setLineWidth(0.2);
        doc.line(tblX + 8, startY + 71, tblX + 78, startY + 71);
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.text('Authorized Signatory', tblX + 43, startY + 75.5, { align: 'center' });
        
        // Right signature box: Receiver's Signature
        doc.line(tblX + 94, startY + 71, tblX + 164, startY + 71);
        doc.text("Receiver's Signature", tblX + 129, startY + 75.5, { align: 'center' });
      };

      const slipsPerPage = 3;
      const totalReceiptPages = Math.ceil(activeFunctionaries.length / slipsPerPage);

      for (let pageIndex = 0; pageIndex < totalReceiptPages; pageIndex++) {
        doc.addPage();
        const startIdx = pageIndex * slipsPerPage;
        const chunk = activeFunctionaries.slice(startIdx, startIdx + slipsPerPage);
        
        chunk.forEach((f, i) => {
          const globalIndex = startIdx + i;
          const slipStartY = 12 + (i * 88);
          drawReceiptSlip(f, globalIndex, slipStartY);
        });
      }

      // Add unified page numbers and footer boundary across ALL generated pages
      const totalPages = doc.getNumberOfPages();
      for (let p = 1; p <= totalPages; p++) {
        doc.setPage(p);
        doc.setDrawColor(200, 205, 215);
        doc.setLineWidth(0.2);
        doc.line(15, 286, 195, 286);
        
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(110, 110, 110);
        const footerLabel = p <= pageNum ? 'Detailed Staff Payout Schedule' : 'Cash Payout Receipts';
        doc.text(`Cash Distribution System • ${footerLabel}`, 15, 290.5);
        doc.setFont('Helvetica', 'bold');
        doc.text(`Page ${p} of ${totalPages}`, 195, 290.5, { align: 'right' });
      }

      setPdfProgress('Saving...');
      doc.save(`Cash_Distribution_Report_${selectedCurrency.code}_${formatDateDDMMYYYY().replace(/\//g, '-')}.pdf`);
    } catch (err) {
      console.error('PDF Generation failed with detailed error:', err);
      alert(`An error occurred while generating the PDF: ${err instanceof Error ? err.message : String(err)}\n\nPlease try again or use the print function.`);
    } finally {
      setIsGeneratingPDF(false);
      setPdfProgress('');
    }
  };

  const handleCopyText = () => {
    const text = generateShareableSummary(summary, functionaries, denominations, selectedCurrency.symbol, isUnlimited, isEquivalentMode, ensureAllDenominations);
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportCSV = () => {
    let csvContent = 'data:text/csv;charset=utf-8,';
    csvContent += `Functionary Name,No of Pensions,Target Payout,Allocated Payout,Status,${denominations.map(d => `${selectedCurrency.code} ${d} (Count),${selectedCurrency.code} ${d} (Total)`).join(',')}\n`;

    functionaries.forEach(f => {
      const alloc = summary.allocations[f.id];
      if (!alloc) return;
      const rowNotes = denominations.map(d => {
        const count = alloc.notes[d] || 0;
        return `${count},${count * d}`;
      }).join(',');
      const statusText = alloc.status.toUpperCase().replace('_', ' ');
      csvContent += `"${f.name}",${f.pensions || 1},${f.amount},${alloc.allocatedAmount},"${statusText}",${rowNotes}\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Cash_Payout_Distribution_${selectedCurrency.code}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleOverrideNoteChange = (fId: string, denom: number, val: string) => {
    const count = parseInt(val, 10);
    const cleanCount = isNaN(count) || count < 0 ? 0 : count;
    
    // Get current override or initialize a blank one
    const currentOverride = manualOverrides[fId] || { ...summary.allocations[fId]?.notes };
    const nextOverride = {
      ...currentOverride,
      [denom]: cleanCount,
    };
    
    onUpdateOverride(fId, nextOverride);
  };

  const toggleRowExpansion = (id: string) => {
    setExpandedRow(expandedRow === id ? null : id);
  };

  const totalPayout = functionaries.reduce((sum, f) => sum + f.amount, 0);

  // Return background colors for different denominations for realistic bill rendering
  const getBillColor = (denom: number) => {
    if (selectedCurrency.code === 'INR') {
      if (denom === 500) return 'bg-stone-100 text-stone-800 border-stone-300 shadow-3xs dark:bg-stone-900 dark:text-stone-100 dark:border-stone-800';
      if (denom === 200) return 'bg-amber-100 text-amber-900 border-amber-300 shadow-3xs dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/50';
      if (denom === 100) return 'bg-sky-100 text-sky-900 border-sky-300 shadow-3xs dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900/50';
      if (denom === 50) return 'bg-cyan-100 text-cyan-900 border-cyan-300 shadow-3xs dark:bg-cyan-950/40 dark:text-cyan-300 dark:border-cyan-900/50';
      if (denom === 20) return 'bg-emerald-100 text-emerald-900 border-emerald-300 shadow-3xs dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/50';
      if (denom === 10) return 'bg-rose-100 text-rose-900 border-rose-300 shadow-3xs dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/50';
      return 'bg-slate-100 text-slate-800 border-slate-300 shadow-3xs dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700';
    }
    if (selectedCurrency.code === 'USD') {
      if (denom === 100) return 'bg-emerald-100 text-emerald-900 border-emerald-300 shadow-3xs dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/50';
      if (denom === 50) return 'bg-teal-100 text-teal-900 border-teal-300 shadow-3xs dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-900/50';
      if (denom === 20) return 'bg-green-100 text-green-900 border-green-300 shadow-3xs dark:bg-green-950/40 dark:text-green-300 dark:border-green-900/50';
      if (denom === 10) return 'bg-amber-100 text-amber-900 border-amber-300 shadow-3xs dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/50';
      if (denom === 5) return 'bg-rose-100 text-rose-900 border-rose-300 shadow-3xs dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/50';
      return 'bg-slate-100 text-slate-800 border-slate-300 shadow-3xs dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700';
    }
    return 'bg-amber-50/80 text-amber-950 border-amber-200 shadow-3xs dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/50';
  };

  const hasAnyOverrides = Object.keys(manualOverrides).length > 0;

  const leftoverDenoms = denominations.filter(d => (summary.leftoverNotes[d] || 0) > 0);
  const totalLeftoverNotes = leftoverDenoms.reduce((sum, d) => sum + (summary.leftoverNotes[d] || 0), 0);

  return (
    <div id="distribution-report-container">
      {/* On-Screen Interactive Report (Hidden in print) */}
      <div className="space-y-6 no-print">
        {/* 1. Metric Cards Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4" id="metrics-row">
          <div className="bg-gradient-to-br from-white via-white to-indigo-50/90 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/40 p-4 sm:p-5 rounded-2xl border border-indigo-200/70 shadow-xs dark:border-indigo-900/50 tile-lift tile-indigo flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-indigo-700/90 tracking-tight block font-display dark:text-indigo-300">
                  Target Payout Total
                </span>
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 shadow-sm shadow-indigo-500/40" />
              </div>
              <span className="text-xl sm:text-2xl font-black text-indigo-950 dark:text-white font-display tabular-nums mt-2 block">
                {formatCurrency(totalPayout, selectedCurrency.symbol)}
              </span>
            </div>
            <span className="text-[11px] text-indigo-700/75 dark:text-indigo-300/80 font-medium mt-2 block font-sans pt-2 border-t border-indigo-100/80 dark:border-indigo-900/40">
              Requested by {functionaries.length} staff
            </span>
          </div>

          <div className="bg-gradient-to-br from-white via-white to-emerald-50/90 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/40 p-4 sm:p-5 rounded-2xl border border-emerald-200/70 shadow-xs dark:border-emerald-900/50 tile-lift tile-emerald flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-emerald-700/90 tracking-tight block font-display dark:text-emerald-300">
                  Allocated Cash
                </span>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-sm shadow-emerald-500/40" />
              </div>
              <span className="text-xl sm:text-2xl font-black text-emerald-700 dark:text-emerald-400 font-display tabular-nums mt-2 block">
                {formatCurrency(summary.totalAllocated, selectedCurrency.symbol)}
              </span>
            </div>
            <span className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80 font-medium mt-2 block font-sans flex items-center gap-1 pt-2 border-t border-emerald-100/80 dark:border-emerald-900/40">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 inline shrink-0" />
              {totalPayout > 0 ? `${Math.round((summary.totalAllocated / totalPayout) * 100)}% Fulfilled` : '0%'}
            </span>
          </div>

          {!isUnlimited ? (
            <>
              <div className="bg-gradient-to-br from-white via-white to-amber-50/90 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/35 p-4 sm:p-5 rounded-2xl border border-amber-200/70 shadow-xs dark:border-amber-900/50 tile-lift tile-amber flex flex-col justify-between" id="metric-leftover-card">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-amber-800/90 tracking-tight block font-display dark:text-amber-300">
                      Leftover in Drawer
                    </span>
                    <span className={`w-2.5 h-2.5 rounded-full ${summary.unallocatedCash > 0 ? 'bg-amber-500 ring-4 ring-amber-500/20' : 'bg-slate-300 dark:bg-slate-700'}`} />
                  </div>
                  <div className="flex items-baseline justify-between gap-1 mt-2">
                    <span className="text-xl sm:text-2xl font-black text-amber-950 dark:text-white font-display tabular-nums block">
                      {formatCurrency(summary.unallocatedCash, selectedCurrency.symbol)}
                    </span>
                    {totalLeftoverNotes > 0 && (
                      <span className="text-[11px] font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                        {totalLeftoverNotes} {totalLeftoverNotes === 1 ? 'note' : 'notes'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-2.5 pt-2 border-t border-amber-100/80 dark:border-amber-900/40">
                  {leftoverDenoms.length > 0 ? (
                    <div>
                      <div className="text-[10px] font-semibold text-amber-700/80 dark:text-amber-300/80 mb-1.5 flex items-center justify-between">
                        <span>Denominations left</span>
                        <span className="font-medium tabular-nums">
                          {leftoverDenoms.length} {leftoverDenoms.length === 1 ? 'type' : 'types'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-0.5 custom-scrollbar">
                        {leftoverDenoms.map(denom => {
                          const count = summary.leftoverNotes[denom] || 0;
                          const denomTotal = count * denom;
                          return (
                            <div
                              key={denom}
                              title={`${count} bill${count > 1 ? 's' : ''} of ${selectedCurrency.symbol}${denom} = ${formatCurrency(denomTotal, selectedCurrency.symbol)}`}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black font-mono tabular-nums border whitespace-nowrap tile-lift tile-amber ${getBillColor(denom)}`}
                            >
                              <span>{selectedCurrency.symbol}{denom}</span>
                              <span className="opacity-45 font-sans font-bold text-[9px]">×</span>
                              <span>{count}</span>
                              <span className="opacity-45 font-sans font-bold text-[9px]">=</span>
                              <span>{formatCurrency(denomTotal, selectedCurrency.symbol)}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700/80 dark:text-emerald-400 py-0.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>0 notes left · All cash allocated</span>
                    </div>
                  )}
                </div>
              </div>

              <div className={`p-4 sm:p-5 rounded-2xl border shadow-xs tile-lift flex flex-col justify-between ${
                summary.unpaidPayout > 0
                  ? 'bg-gradient-to-br from-white via-rose-50/40 to-rose-100/70 border-rose-200/80 dark:from-slate-900 dark:to-rose-950/40 dark:border-rose-900/60 tile-rose'
                  : 'bg-gradient-to-br from-white via-white to-sky-50/80 border-sky-200/70 dark:from-slate-900 dark:to-sky-950/35 dark:border-sky-900/50 tile-sky'
              }`}>
                <div>
                  <div className="flex items-center justify-between">
                    <span className={`text-[11px] font-bold tracking-tight block font-display ${
                      summary.unpaidPayout > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-sky-700/90 dark:text-sky-300'
                    }`}>
                      Cash Shortfall
                    </span>
                    <span className={`w-2.5 h-2.5 rounded-full ${summary.unpaidPayout > 0 ? 'bg-rose-500 animate-pulse' : 'bg-sky-400'}`} />
                  </div>
                  <span className={`text-xl sm:text-2xl font-black font-display tabular-nums mt-2 block ${summary.unpaidPayout > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-sky-900 dark:text-white'}`}>
                    {formatCurrency(summary.unpaidPayout, selectedCurrency.symbol)}
                  </span>
                </div>
                <span className={`text-[11px] font-medium mt-2 block font-sans pt-2 border-t ${
                  summary.unpaidPayout > 0
                    ? 'text-rose-700/80 border-rose-100 dark:text-rose-300/80 dark:border-rose-900/40'
                    : 'text-sky-700/80 border-sky-100 dark:text-sky-300/80 dark:border-sky-900/40'
                }`}>
                  {summary.unpaidPayout > 0 ? 'Unsatisfied payout total' : 'All target payouts covered'}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="bg-gradient-to-br from-indigo-50 via-violet-50/80 to-sky-50/70 p-4 sm:p-5 rounded-2xl border border-indigo-200/70 dark:from-indigo-950/50 dark:via-violet-950/35 dark:to-slate-900 dark:border-indigo-800/60 col-span-2 flex flex-col justify-center shadow-xs tile-lift tile-violet">
                <span className="text-[11px] font-bold text-violet-700 tracking-tight block font-display dark:text-violet-300">
                  Perfect Change Mode Active
                </span>
                <span className="text-sm font-black text-indigo-950 dark:text-white font-display mt-1 block">
                  Unlimited Cash Reserves Enabled
                </span>
                <span className="text-[11px] text-indigo-700/80 dark:text-indigo-200/80 font-medium mt-0.5 block font-sans">
                  No note shortages. Exact breakdown calculated.
                </span>
              </div>
            </>
          )}
        </div>

      {/* 2. Mode-Specific Displays */}
      {isUnlimited && (
        <div className="bg-gradient-to-br from-amber-600 to-rose-500 text-white rounded-2xl p-6 shadow-md shadow-rose-100 dark:from-rose-950 dark:to-amber-950 dark:shadow-none dark:border dark:border-slate-800" id="bank-order-panel">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-4">
            <div>
              <h3 className="text-base font-display font-black tracking-tight">🏦 Bank Cash Withdrawal Checklist</h3>
              <p className="text-xs text-rose-50 mt-0.5 font-medium">
                Take this list to the teller to withdraw the exact coins & notes required.
              </p>
            </div>
            <button
              onClick={handleCopyText}
              className="flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-rose-50 text-rose-800 rounded-xl text-xs font-black transition-all cursor-pointer shadow-3xs dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-rose-300"
            >
              <Clipboard className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              Copy Bank Order
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3" id="bank-order-grid">
            {denominations.map(denom => {
              const notesNeeded = summary.notesNeededForPerfectPayout[denom] || 0;
              if (notesNeeded <= 0) return null;
              return (
                <div key={denom} className="bg-white/15 border border-white/25 rounded-xl p-3 flex flex-col justify-between backdrop-blur-xs hover:bg-white/20 dark:bg-slate-900/50 dark:border-slate-700 tile-lift tile-rose">
                  <span className="text-[10px] font-bold text-rose-100">
                    {selectedCurrency.symbol}
                    {denom} Notes
                  </span>
                  <span className="text-xl font-black font-mono text-white mt-1">
                    {notesNeeded} <span className="text-xs font-normal">bills</span>
                  </span>
                  <span className="text-[10px] text-rose-100 mt-0.5">
                    Value: {formatCurrency(notesNeeded * denom, selectedCurrency.symbol)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Drawer Leftover Balance & Denominations Banner */}
      {!isUnlimited && summary.unallocatedCash > 0 && (
        <div className="bg-gradient-to-r from-amber-500/10 via-amber-50/50 to-orange-50/20 border border-amber-200/80 rounded-2xl p-4 sm:p-5 dark:from-amber-950/20 dark:via-slate-900/60 dark:to-slate-900/80 dark:border-amber-900/50 shadow-xs transition-all" id="leftover-remnant-panel">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3.5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-300/40 dark:border-amber-800/60 flex items-center justify-center font-bold text-base shrink-0 shadow-3xs">
                💼
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                    Drawer Leftover Balance: {formatCurrency(summary.unallocatedCash, selectedCurrency.symbol)}
                  </h3>
                  <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-950/80 dark:text-amber-300 dark:border-amber-800/80 shadow-3xs">
                    {totalLeftoverNotes} {totalLeftoverNotes === 1 ? 'note' : 'notes'} remaining
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                  Physical currency denominations left behind in your vault drawer after this payout round.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
            {denominations.map(denom => {
              const count = summary.leftoverNotes[denom] || 0;
              if (count <= 0) return null;
              return (
                <div
                  key={denom}
                  className="bg-white dark:bg-slate-900/90 rounded-xl p-3 border border-amber-200/80 dark:border-amber-900/50 shadow-xs flex flex-col items-center justify-center text-center tile-lift tile-amber"
                >
                  <span className="text-xs font-black font-mono text-amber-700 dark:text-amber-400">
                    {selectedCurrency.symbol}{denom}
                  </span>
                  <span className="text-lg font-black font-mono text-slate-900 dark:text-white my-0.5">
                    {count} <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">{count === 1 ? 'bill' : 'bills'}</span>
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 font-mono">
                    {formatCurrency(count * denom, selectedCurrency.symbol)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Irreducible Denomination Mismatch Notice (only shown if vault cash truly cannot cover shortfall exactly) */}
      {!isUnlimited && summary.unpaidPayout > 0 && summary.unallocatedCash > 0 && (
        <div
          className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 rounded-2xl p-4 flex items-start gap-3 shadow-xs"
          id="denomination-mismatch-alert"
        >
          <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h4 className="text-sm font-bold font-display text-rose-900 dark:text-rose-200">
              Exact Change Not Available for Remaining {formatCurrency(summary.unpaidPayout, selectedCurrency.symbol)} Shortfall
            </h4>
            <p className="text-xs text-rose-700 dark:text-rose-300/90 mt-0.5">
              All possible note swaps and reallocations were applied, but the {formatCurrency(summary.unallocatedCash, selectedCurrency.symbol)} left in the vault cannot form exact bills to cover the remaining shortfall without overpaying an employee. Add or exchange smaller denominations to settle the exact balance.
            </p>
          </div>
        </div>
      )}

      {/* 3. Detailed Distribution breakdown */}
      {(() => {
        const activeRows = functionaries.filter(f => f.amount > 0);
        const totalPensionsCount = activeRows.reduce((sum, f) => sum + (f.pensions || 1), 0);
        const totalTargetAmt = activeRows.reduce((sum, f) => sum + f.amount, 0);
        const totalAllocatedAmt = activeRows.reduce((sum, f) => sum + (summary.allocations[f.id]?.allocatedAmount || 0), 0);
        const totalAllocatedNotes = activeRows.reduce((sum, f) => {
          const alloc = summary.allocations[f.id];
          if (!alloc) return sum;
          return sum + denominations.reduce((ns, d) => ns + (alloc.notes[d] || 0), 0);
        }, 0);
        const overrideCount = activeRows.filter(f => !!manualOverrides[f.id]).length;

        const renderStatusText = (f: Functionary, allocatedAmount: number, status: string) => {
          if (status === 'fully_paid') {
            return (
              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                Exact match
              </span>
            );
          }
          if (status === 'partially_paid') {
            return (
              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
                Short {formatCurrency(f.amount - allocatedAmount, selectedCurrency.symbol)}
              </span>
            );
          }
          if (status === 'overpaid') {
            return (
              <span className="text-[11px] font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap">
                Over +{formatCurrency(allocatedAmount - f.amount, selectedCurrency.symbol)}
              </span>
            );
          }
          return (
            <span className="text-[11px] font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap">
              Unpaid
            </span>
          );
        };

        const getDenomTheme = (denom: number) => {
          if (selectedCurrency.code === 'INR') {
            if (denom === 500) return { tile: 'bg-indigo-50/75 border-indigo-200/75 hover:bg-indigo-50 dark:bg-indigo-950/35 dark:border-indigo-800/60 dark:hover:bg-indigo-950/55 tile-indigo', label: 'text-indigo-700 dark:text-indigo-300', total: 'text-indigo-950 dark:text-indigo-100' };
            if (denom === 200) return { tile: 'bg-amber-50/75 border-amber-200/80 hover:bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800/60 dark:hover:bg-amber-950/50 tile-amber', label: 'text-amber-800 dark:text-amber-300', total: 'text-amber-950 dark:text-amber-100' };
            if (denom === 100) return { tile: 'bg-sky-50/75 border-sky-200/80 hover:bg-sky-50 dark:bg-sky-950/35 dark:border-sky-800/60 dark:hover:bg-sky-950/55 tile-sky', label: 'text-sky-700 dark:text-sky-300', total: 'text-sky-950 dark:text-sky-100' };
            if (denom === 50) return { tile: 'bg-teal-50/75 border-teal-200/80 hover:bg-teal-50 dark:bg-teal-950/35 dark:border-teal-800/60 dark:hover:bg-teal-950/55 tile-teal', label: 'text-teal-700 dark:text-teal-300', total: 'text-teal-950 dark:text-teal-100' };
            if (denom === 20) return { tile: 'bg-emerald-50/75 border-emerald-200/80 hover:bg-emerald-50 dark:bg-emerald-950/35 dark:border-emerald-800/60 dark:hover:bg-emerald-950/55 tile-emerald', label: 'text-emerald-700 dark:text-emerald-300', total: 'text-emerald-950 dark:text-emerald-100' };
            if (denom === 10) return { tile: 'bg-rose-50/75 border-rose-200/80 hover:bg-rose-50 dark:bg-rose-950/35 dark:border-rose-800/60 dark:hover:bg-rose-950/55 tile-rose', label: 'text-rose-700 dark:text-rose-300', total: 'text-rose-950 dark:text-rose-100' };
            return { tile: 'bg-violet-50/75 border-violet-200/80 hover:bg-violet-50 dark:bg-violet-950/35 dark:border-violet-800/60 dark:hover:bg-violet-950/55 tile-violet', label: 'text-violet-700 dark:text-violet-300', total: 'text-violet-950 dark:text-violet-100' };
          }
          if (selectedCurrency.code === 'USD') {
            if (denom === 100) return { tile: 'bg-emerald-50/75 border-emerald-200/80 hover:bg-emerald-50 dark:bg-emerald-950/35 dark:border-emerald-800/60 tile-emerald', label: 'text-emerald-700 dark:text-emerald-300', total: 'text-emerald-950 dark:text-emerald-100' };
            if (denom === 50) return { tile: 'bg-teal-50/75 border-teal-200/80 hover:bg-teal-50 dark:bg-teal-950/35 dark:border-teal-800/60 tile-teal', label: 'text-teal-700 dark:text-teal-300', total: 'text-teal-950 dark:text-teal-100' };
            if (denom === 20) return { tile: 'bg-sky-50/75 border-sky-200/80 hover:bg-sky-50 dark:bg-sky-950/35 dark:border-sky-800/60 tile-sky', label: 'text-sky-700 dark:text-sky-300', total: 'text-sky-950 dark:text-sky-100' };
            if (denom === 10) return { tile: 'bg-amber-50/75 border-amber-200/80 hover:bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800/60 tile-amber', label: 'text-amber-800 dark:text-amber-300', total: 'text-amber-950 dark:text-amber-100' };
            if (denom === 5) return { tile: 'bg-rose-50/75 border-rose-200/80 hover:bg-rose-50 dark:bg-rose-950/35 dark:border-rose-800/60 tile-rose', label: 'text-rose-700 dark:text-rose-300', total: 'text-rose-950 dark:text-rose-100' };
            return { tile: 'bg-indigo-50/75 border-indigo-200/75 hover:bg-indigo-50 dark:bg-indigo-950/35 dark:border-indigo-800/60 tile-indigo', label: 'text-indigo-700 dark:text-indigo-300', total: 'text-indigo-950 dark:text-indigo-100' };
          }
          const palette = [
            { tile: 'bg-indigo-50/75 border-indigo-200/75 hover:bg-indigo-50 dark:bg-indigo-950/35 dark:border-indigo-800/60 tile-indigo', label: 'text-indigo-700 dark:text-indigo-300', total: 'text-indigo-950 dark:text-indigo-100' },
            { tile: 'bg-amber-50/75 border-amber-200/80 hover:bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800/60 tile-amber', label: 'text-amber-800 dark:text-amber-300', total: 'text-amber-950 dark:text-amber-100' },
            { tile: 'bg-sky-50/75 border-sky-200/80 hover:bg-sky-50 dark:bg-sky-950/35 dark:border-sky-800/60 tile-sky', label: 'text-sky-700 dark:text-sky-300', total: 'text-sky-950 dark:text-sky-100' },
            { tile: 'bg-teal-50/75 border-teal-200/80 hover:bg-teal-50 dark:bg-teal-950/35 dark:border-teal-800/60 tile-teal', label: 'text-teal-700 dark:text-teal-300', total: 'text-teal-950 dark:text-teal-100' },
            { tile: 'bg-emerald-50/75 border-emerald-200/80 hover:bg-emerald-50 dark:bg-emerald-950/35 dark:border-emerald-800/60 tile-emerald', label: 'text-emerald-700 dark:text-emerald-300', total: 'text-emerald-950 dark:text-emerald-100' },
            { tile: 'bg-violet-50/75 border-violet-200/80 hover:bg-violet-50 dark:bg-violet-950/35 dark:border-violet-800/60 tile-violet', label: 'text-violet-700 dark:text-violet-300', total: 'text-violet-950 dark:text-violet-100' },
            { tile: 'bg-rose-50/75 border-rose-200/80 hover:bg-rose-50 dark:bg-rose-950/35 dark:border-rose-800/60 tile-rose', label: 'text-rose-700 dark:text-rose-300', total: 'text-rose-950 dark:text-rose-100' },
          ];
          const idx = Math.max(0, denominations.indexOf(denom)) % palette.length;
          return palette[idx];
        };

        const renderDenominationGrid = (notes: Record<number, number>) => {
          const activeDenoms = denominations.filter(d => (notes[d] || 0) > 0);
          if (activeDenoms.length === 0) {
            return <span className="text-xs text-slate-400 dark:text-slate-500">No notes allocated</span>;
          }
          return (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
              {activeDenoms.map(denom => {
                const count = notes[denom] || 0;
                const theme = getDenomTheme(denom);
                return (
                  <div
                    key={denom}
                    className={`flex items-baseline justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono tabular-nums min-w-0 tile-lift ${theme.tile}`}
                  >
                    <span className={`${theme.label} whitespace-nowrap font-semibold`}>
                      {selectedCurrency.symbol}{denom}
                      <span className="mx-1 opacity-50 font-sans">×</span>
                      <span className={theme.total}>{count}</span>
                    </span>
                    <span className={`font-bold ${theme.total} whitespace-nowrap`}>
                      {formatCurrency(count * denom, selectedCurrency.symbol)}
                    </span>
                  </div>
                );
              })}
            </div>
          );
        };

        const renderTuningPanel = (f: Functionary, allocatedAmount: number, notes: Record<number, number>, isOverridden: boolean) => {
          const diff = allocatedAmount - f.amount;
          return (
            <div className="px-5 sm:px-6 py-4 sm:py-5 bg-gradient-to-br from-indigo-50/55 via-slate-50/90 to-sky-50/50 dark:from-indigo-950/30 dark:via-slate-950/75 dark:to-sky-950/20 border-t border-indigo-100/80 dark:border-slate-800 no-print">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-indigo-950 dark:text-white">
                  <Sliders className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>Adjust denomination counts</span>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                  <span className="font-normal text-slate-600 dark:text-slate-400 truncate max-w-[200px] sm:max-w-xs">{f.name}</span>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  {diff === 0 ? (
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      Exact match ({formatCurrency(allocatedAmount, selectedCurrency.symbol)})
                    </span>
                  ) : diff > 0 ? (
                    <span className="font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
                      Over-allocated +{formatCurrency(diff, selectedCurrency.symbol)}
                    </span>
                  ) : (
                    <span className="font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                      Shortfall −{formatCurrency(Math.abs(diff), selectedCurrency.symbol)}
                    </span>
                  )}
                  {isOverridden && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateOverride(f.id, null);
                      }}
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300 underline underline-offset-2 cursor-pointer whitespace-nowrap"
                    >
                      Reset to auto
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5">
                {denominations.map(denom => {
                  const count = notes[denom] || 0;
                  const denomTotal = count * denom;
                  const theme = getDenomTheme(denom);
                  return (
                    <div
                      key={denom}
                      className={`px-3 py-2.5 rounded-xl border tile-lift ${theme.tile}`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1.5">
                        <label
                          htmlFor={`override-${f.id}-${denom}`}
                          className={`text-[11px] font-mono font-bold whitespace-nowrap ${theme.label}`}
                        >
                          {selectedCurrency.symbol}{denom}
                        </label>
                        <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          notes
                        </span>
                      </div>
                      <input
                        id={`override-${f.id}-${denom}`}
                        type="number"
                        min="0"
                        value={count || ''}
                        placeholder="0"
                        onChange={e => handleOverrideNoteChange(f.id, denom, e.target.value)}
                        className="w-full h-8 px-2 text-right text-xs font-mono tabular-nums font-bold rounded-md border border-slate-200/90 dark:border-slate-700 bg-white/95 dark:bg-slate-950/90 text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-colors"
                      />
                      <div
                        className={`mt-1.5 text-right text-[11px] font-mono tabular-nums whitespace-nowrap ${
                          count > 0
                            ? `font-bold ${theme.total}`
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        = {formatCurrency(denomTotal, selectedCurrency.symbol)}
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="mt-3.5 text-[11px] text-slate-600 dark:text-slate-400">
                Editing counts locks this employee&apos;s allocation and automatically recalculates remaining payouts from the available drawer.
              </p>
            </div>
          );
        };

        return (
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl border border-indigo-200/70 dark:border-slate-800 shadow-xs min-w-0 max-w-full overflow-hidden"
            id="breakdown-details-card"
          >
            {/* Header toolbar */}
            <div className="px-5 sm:px-6 py-4 sm:py-5 bg-gradient-to-r from-indigo-50/90 via-sky-50/50 to-emerald-50/40 dark:from-indigo-950/45 dark:via-slate-900 dark:to-emerald-950/25 border-b border-indigo-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-display font-bold text-indigo-950 dark:text-white text-base sm:text-lg tracking-tight">
                  Staff Payout Breakdown
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-medium text-indigo-700 dark:text-indigo-300">{isEquivalentMode ? 'Equivalent Division' : 'Greedy Division'}</span>
                  {ensureAllDenominations && (
                    <>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="font-medium text-teal-700 dark:text-teal-300">Variety Mode</span>
                    </>
                  )}
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="tabular-nums">{activeRows.length} {activeRows.length === 1 ? 'employee' : 'employees'}</span>
                  {overrideCount > 0 && (
                    <>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="text-amber-700 dark:text-amber-400 font-semibold tabular-nums">
                        {overrideCount} customized
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap no-print">
                {hasAnyOverrides && (
                  <button
                    type="button"
                    onClick={onClearOverrides}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-medium text-rose-700 dark:text-rose-300 tile-lift tile-rose cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                    id="reset-overrides-btn"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCopyText}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-sky-50/70 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 tile-lift tile-sky cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  id="copy-report-btn"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
                    </>
                  ) : (
                    <>
                      <Clipboard className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      Copy Summary
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-emerald-50/70 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 tile-lift tile-emerald cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  id="export-csv-btn"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  CSV Export
                </button>

                <span className="hidden sm:block w-px h-5 bg-indigo-200/80 dark:bg-slate-700 mx-0.5" aria-hidden="true" />

                <button
                  type="button"
                  onClick={handleDownloadPDF}
                  disabled={isGeneratingPDF}
                  className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    isGeneratingPDF
                      ? 'bg-amber-50 border-amber-200 text-amber-800 cursor-not-allowed dark:bg-amber-950/40 dark:border-amber-900/60 dark:text-amber-300'
                      : 'bg-white hover:bg-violet-50 border-violet-200 text-violet-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-violet-800/70 dark:text-violet-200 tile-lift tile-violet'
                  }`}
                  id="download-pdf-btn"
                >
                  <Download className={`w-3.5 h-3.5 ${isGeneratingPDF ? 'animate-bounce' : 'text-violet-600 dark:text-violet-300'}`} />
                  {isGeneratingPDF ? pdfProgress : 'Download PDF'}
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-semibold tile-lift tile-indigo cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-slate-900"
                  id="print-slips-btn"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Receipts
                </button>
              </div>
            </div>

            {activeRows.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No active staff payouts yet</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Add staff members with payout amounts to generate the denomination schedule.</p>
              </div>
            ) : (
              <div id="functionary-allocations-list">
                {/* Desktop Tabular Ledger */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse table-fixed">
                    <thead>
                      <tr className="bg-gradient-to-r from-slate-50 via-indigo-50/45 to-slate-50 dark:from-slate-800/70 dark:via-indigo-950/35 dark:to-slate-800/70 border-b border-indigo-100/80 dark:border-slate-800 text-[11px] font-semibold text-indigo-900/75 dark:text-indigo-200/85">
                        <th className="py-3 pl-6 pr-3 w-[22%]">Staff member</th>
                        <th className="py-3 px-2 text-center w-[8%]">Pensions</th>
                        <th className="py-3 px-3 text-right w-[12%]">Target</th>
                        <th className="py-3 px-3 text-right w-[13%]">Allocated</th>
                        <th className="py-3 px-4 w-[36%]">Denomination breakdown</th>
                        <th className="py-3 pl-2 pr-6 text-right w-[9%]"><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                      {activeRows.map(f => {
                        const alloc = summary.allocations[f.id];
                        if (!alloc) return null;
                        const isExpanded = expandedRow === f.id;
                        const isOverridden = !!manualOverrides[f.id];
                        const rowGlowClass =
                          alloc.status === 'fully_paid'
                            ? 'row-emerald hover:bg-emerald-50/35 dark:hover:bg-emerald-950/20'
                            : alloc.status === 'partially_paid'
                              ? 'row-amber hover:bg-amber-50/40 dark:hover:bg-amber-950/20'
                              : 'row-rose hover:bg-rose-50/40 dark:hover:bg-rose-950/20';

                        return (
                          <React.Fragment key={f.id}>
                            <tr
                              id={`alloc-card-${f.id}`}
                              onClick={() => toggleRowExpansion(f.id)}
                              className={`cursor-pointer align-top row-lift ${rowGlowClass} ${
                                isExpanded
                                  ? 'bg-indigo-50/45 dark:bg-indigo-950/25'
                                  : 'bg-white dark:bg-slate-900'
                              }`}
                            >
                              <td className="py-3.5 pl-6 pr-3 min-w-0">
                                <div className="text-[13px] font-semibold text-slate-900 dark:text-white leading-snug break-words [overflow-wrap:anywhere]">
                                  {f.name}
                                </div>
                                {f.notes && (
                                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 italic leading-snug break-words [overflow-wrap:anywhere]">
                                    {f.notes}
                                  </div>
                                )}
                                {isOverridden && (
                                  <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                    <Lock className="w-3 h-3 shrink-0" />
                                    <span>Customized</span>
                                  </div>
                                )}
                              </td>

                              <td className="py-3.5 px-2 text-center font-mono tabular-nums text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                                {f.pensions || 1}
                              </td>

                              <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[13px] font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {formatCurrency(f.amount, selectedCurrency.symbol)}
                              </td>

                              <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                <div
                                  className={`font-mono tabular-nums text-[13px] font-bold ${
                                    alloc.status === 'fully_paid'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : alloc.status === 'partially_paid'
                                        ? 'text-amber-700 dark:text-amber-300'
                                        : 'text-rose-700 dark:text-rose-300'
                                  }`}
                                >
                                  {formatCurrency(alloc.allocatedAmount, selectedCurrency.symbol)}
                                </div>
                                <div className="mt-0.5">
                                  {renderStatusText(f, alloc.allocatedAmount, alloc.status)}
                                </div>
                              </td>

                              <td className="py-3.5 px-4 min-w-0">
                                {renderDenominationGrid(alloc.notes)}
                              </td>

                              <td className="py-3 pl-2 pr-6 text-right no-print">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleRowExpansion(f.id);
                                  }}
                                  aria-expanded={isExpanded}
                                  className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                                    isExpanded
                                      ? 'bg-indigo-600 text-white shadow-xs'
                                      : 'text-indigo-700 hover:text-indigo-900 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:text-white dark:hover:bg-indigo-950/60'
                                  }`}
                                >
                                  <span>{isExpanded ? 'Close' : 'Adjust'}</span>
                                  {isExpanded ? (
                                    <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                </button>
                              </td>
                            </tr>

                            {isExpanded && (
                              <tr>
                                <td colSpan={6} className="p-0">
                                  {renderTuningPanel(f, alloc.allocatedAmount, alloc.notes, isOverridden)}
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-gradient-to-r from-indigo-50/75 via-sky-50/40 to-emerald-50/60 dark:from-indigo-950/35 dark:via-slate-800/60 dark:to-emerald-950/25 border-t border-indigo-100 dark:border-slate-800 text-xs">
                        <td className="py-3.5 pl-6 pr-3 font-bold text-indigo-950 dark:text-white">
                          Total ({activeRows.length} {activeRows.length === 1 ? 'employee' : 'employees'})
                        </td>
                        <td className="py-3.5 px-2 text-center font-mono tabular-nums font-bold text-indigo-700 dark:text-indigo-300">
                          {totalPensionsCount}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white whitespace-nowrap">
                          {formatCurrency(totalTargetAmt, selectedCurrency.symbol)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {formatCurrency(totalAllocatedAmt, selectedCurrency.symbol)}
                        </td>
                        <td colSpan={2} className="py-3.5 px-4 pr-6 text-slate-600 dark:text-slate-300 font-semibold tabular-nums">
                          {totalAllocatedNotes} {totalAllocatedNotes === 1 ? 'note' : 'notes'} allocated
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Mobile Stacked Ledger */}
                <div className="md:hidden p-3 space-y-2.5">
                  {activeRows.map(f => {
                    const alloc = summary.allocations[f.id];
                    if (!alloc) return null;
                    const isExpanded = expandedRow === f.id;
                    const isOverridden = !!manualOverrides[f.id];
                    const mobileTone =
                      alloc.status === 'fully_paid'
                        ? 'tile-emerald border-emerald-200/70 dark:border-emerald-900/50'
                        : alloc.status === 'partially_paid'
                          ? 'tile-amber border-amber-200/70 dark:border-amber-900/50'
                          : 'tile-rose border-rose-200/70 dark:border-rose-900/50';

                    return (
                      <div
                        key={f.id}
                        className={`rounded-xl border overflow-hidden tile-lift ${mobileTone} ${
                          isExpanded ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : 'bg-white dark:bg-slate-900'
                        }`}
                      >
                        <div
                          onClick={() => toggleRowExpansion(f.id)}
                          className="p-4 cursor-pointer select-none space-y-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h4 className="text-sm font-semibold text-slate-900 dark:text-white leading-snug break-words [overflow-wrap:anywhere]">
                                {f.name}
                              </h4>
                              {f.notes && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 italic mt-0.5 break-words [overflow-wrap:anywhere]">
                                  {f.notes}
                                </p>
                              )}
                              <div className="mt-1 flex items-center gap-2 flex-wrap">
                                {renderStatusText(f, alloc.allocatedAmount, alloc.status)}
                                {isOverridden && (
                                  <>
                                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                      <Lock className="w-3 h-3" /> Customized
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleRowExpansion(f.id);
                              }}
                              aria-expanded={isExpanded}
                              className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-semibold shrink-0 no-print ${
                                isExpanded
                                  ? 'bg-indigo-600 text-white'
                                  : 'text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50'
                              }`}
                            >
                              <span>{isExpanded ? 'Close' : 'Adjust'}</span>
                              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-slate-100 dark:border-slate-800/80">
                            <div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">Pensions</div>
                              <div className="text-xs font-mono tabular-nums font-bold text-indigo-700 dark:text-indigo-300 mt-0.5">
                                {f.pensions || 1}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">Target</div>
                              <div className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
                                {formatCurrency(f.amount, selectedCurrency.symbol)}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">Allocated</div>
                              <div
                                className={`text-xs font-mono tabular-nums font-bold mt-0.5 ${
                                  alloc.status === 'fully_paid'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : alloc.status === 'partially_paid'
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : 'text-rose-700 dark:text-rose-300'
                                }`}
                              >
                                {formatCurrency(alloc.allocatedAmount, selectedCurrency.symbol)}
                              </div>
                            </div>
                          </div>

                          <div>
                            {renderDenominationGrid(alloc.notes)}
                          </div>
                        </div>

                        {isExpanded && renderTuningPanel(f, alloc.allocatedAmount, alloc.notes, isOverridden)}
                      </div>
                    );
                  })}

                  <div className="px-4 py-3 rounded-xl bg-gradient-to-r from-indigo-50/80 via-sky-50/40 to-emerald-50/70 dark:from-indigo-950/35 dark:via-slate-800/60 dark:to-emerald-950/25 border border-indigo-100 dark:border-slate-800 flex items-center justify-between text-xs">
                    <span className="font-bold text-indigo-950 dark:text-white">
                      Total ({activeRows.length} · {totalAllocatedNotes} notes)
                    </span>
                    <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(totalAllocatedAmt, selectedCurrency.symbol)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Close the On-Screen Interactive Report wrapper */}
      </div>

      {/* Print Page 1: Detailed Staff Payout Schedule (Hidden on screen, styled for ISO A4 print) */}
      <div className="hidden print:block print-only print-page text-black" id="printable-schedule-page" style={{ backgroundColor: '#ffffff', color: '#000000' }}>
        {/* Header */}
        <div className="flex justify-between items-center border-b border-black pb-3 mb-6 bg-white">
          <div>
            <h1 className="font-display font-extrabold text-lg text-black uppercase tracking-tight">
              Detailed Staff Payout Schedule
            </h1>
            <p className="text-[10px] text-black font-mono mt-0.5">
              Report Generated: {formatDateDDMMYYYY()}
            </p>
          </div>
          <div className="text-right text-[10px] text-black bg-white">
            <span className="font-bold">Allocation Mode: </span>
            <span className="font-semibold text-black bg-white px-2 py-0.5 rounded border border-black">
              {isEquivalentMode ? 'Equivalent Division' : 'Greedy Division'}
            </span>
          </div>
        </div>

        {/* Elegant Schedule Table with strict table and cell boundaries */}
        <div className="border-2 border-black rounded-lg overflow-hidden mt-4 bg-white">
          <table className="w-full text-left border-collapse table-fixed bg-white">
            <thead>
              <tr className="bg-slate-100 text-[10px] font-extrabold uppercase text-black border-b-2 border-black">
                <th className="py-2.5 px-3 w-[24%] text-black border-r border-black">Staff / Functionary</th>
                <th className="py-2.5 px-2 text-center w-[8%] text-black border-r border-black">Pensions</th>
                <th className="py-2.5 px-3 text-right w-[13%] text-black border-r border-black">Target Share</th>
                <th className="py-2.5 px-3 text-right w-[13%] text-black border-r border-black">Allocated Amt</th>
                <th className="py-2.5 px-3 text-left w-[42%] text-black">Denomination Breakdown</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black text-[11px] bg-white">
              {functionaries.filter(f => f.amount > 0).map(f => {
                const alloc = summary.allocations[f.id];
                if (!alloc) return null;

                const hasNotes = Object.entries(alloc.notes).some(([_, count]) => count > 0);
                const activeDenoms = denominations.filter(denom => (alloc.notes[denom] || 0) > 0);

                return (
                  <tr key={f.id} className="bg-white text-black border-b border-black">
                    <td className="py-2 px-3 font-bold text-black break-words [overflow-wrap:anywhere] [word-break:break-word] whitespace-normal bg-white border-r border-black align-top min-w-0">
                      <div className="break-words [overflow-wrap:anywhere]">{f.name}</div>
                      {f.notes && (
                        <div className="text-[9px] text-slate-700 font-normal italic mt-0.5 break-words [overflow-wrap:anywhere]">
                          Note: {f.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-2 text-center font-semibold text-black bg-white border-r border-black align-top font-mono">
                      {f.pensions || 1}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-black bg-white border-r border-black align-top whitespace-nowrap">
                      {formatCurrency(f.amount, selectedCurrency.symbol)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-black bg-white border-r border-black align-top whitespace-nowrap">
                      {formatCurrency(alloc.allocatedAmount, selectedCurrency.symbol)}
                    </td>
                    <td className="py-2 px-3 text-left bg-white align-top break-words [overflow-wrap:anywhere] whitespace-normal min-w-0">
                      <div className="flex flex-wrap gap-x-2 gap-y-1 items-center justify-start bg-white text-[10px] font-mono text-black font-semibold break-words [overflow-wrap:anywhere]">
                        {activeDenoms.map((denom, idx) => {
                          const count = alloc.notes[denom] || 0;
                          return (
                            <span key={denom} className="whitespace-nowrap">
                              {selectedCurrency.symbol}{denom}×{count} = {formatCurrency(count * denom, selectedCurrency.symbol)}{idx < activeDenoms.length - 1 ? " ," : ""}
                            </span>
                          );
                        })}
                        {!hasNotes && (
                          <span className="text-[10px] text-black font-mono italic">None</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Footer block for Detailed Schedule with strict boundary */}
          <div className="p-3 bg-slate-50 border-t-2 border-black flex justify-between items-start text-[10px] text-black">
            <div>
              <p className="font-semibold text-black">Total Payout Fulfilled: <span className="font-bold text-black font-mono">{formatCurrency(summary.totalAllocated, selectedCurrency.symbol)}</span></p>
              {!isUnlimited && summary.unallocatedCash > 0 && (
                <p className="text-[9px] text-black font-semibold mt-1">
                  Leftover in Drawer: <span className="font-bold font-mono">{formatCurrency(summary.unallocatedCash, selectedCurrency.symbol)}</span>
                  {' '}({denominations.filter(d => (summary.leftoverNotes[d] || 0) > 0).map(d => {
                    const count = summary.leftoverNotes[d] || 0;
                    return `${selectedCurrency.symbol}${d}×${count} = ${formatCurrency(count * d, selectedCurrency.symbol)}`;
                  }).join(', ')})
                </p>
              )}
            </div>
            <div>
              <p className="font-mono text-black font-semibold">ISO A4 Payout Schedule</p>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Beautiful Printable Payout Slips (Hidden in normal screen, styled for print only) */}
      <div className="hidden print:block print-only receipts-container" id="printable-slips-container">
        {(() => {
          const activeFunctionaries = functionaries.filter(f => f.amount > 0);
          const chunks: Functionary[][] = [];
          for (let i = 0; i < activeFunctionaries.length; i += 3) {
            chunks.push(activeFunctionaries.slice(i, i + 3));
          }
          
          return chunks.map((chunk, pageIndex) => (
            <div key={pageIndex} className="receipt-page" style={{ backgroundColor: '#ffffff', color: '#000000' }}>
              {chunk.map((f, i) => {
                const globalIndex = pageIndex * 3 + i;
                const alloc = summary.allocations[f.id];
                if (!alloc) return null;
                
                return (
                  <div key={f.id} className="print-card bg-transparent text-black border border-dashed border-black">
                    {/* Header */}
                    <div className="flex justify-between items-start border-b border-dashed border-black pb-2 bg-transparent">
                      <div>
                        <h3 className="font-display font-bold text-sm text-black">CASH PAYOUT RECEIPT</h3>
                        <p className="text-[9px] text-black font-mono font-bold">Slip #{globalIndex + 1} • {formatDateDDMMYYYY()}</p>
                      </div>
                      <div className="text-right text-black bg-transparent">
                        <span className="text-[9px] uppercase font-bold text-black tracking-wider">Amount Paid</span>
                        <p className="text-base font-bold font-mono text-black bg-transparent">{formatCurrency(alloc.allocatedAmount, selectedCurrency.symbol)}</p>
                      </div>
                    </div>

                    {/* Details Grid with strict column wrapping */}
                    <div className="grid grid-cols-3 gap-2 text-[11px] pt-1 bg-transparent text-black min-w-0">
                      <div className="bg-transparent break-words [overflow-wrap:anywhere] min-w-0">
                        <span className="text-[9px] text-black block font-bold uppercase bg-transparent">Paid To (Functionary):</span>
                        <span className="font-bold text-black bg-transparent break-words [overflow-wrap:anywhere]">{f.name}</span>
                        {f.notes && (
                          <span className="text-[9px] text-slate-700 block italic bg-transparent mt-0.5 break-words [overflow-wrap:anywhere]">
                            ({f.notes})
                          </span>
                        )}
                      </div>
                      <div className="text-center bg-transparent">
                        <span className="text-[9px] text-black block font-bold uppercase bg-transparent">No of Pensions:</span>
                        <span className="font-bold text-black bg-transparent font-mono">{f.pensions || 1}</span>
                      </div>
                      <div className="text-right bg-transparent">
                        <span className="text-[9px] text-black block font-bold uppercase bg-transparent">Target Share:</span>
                        <span className="font-mono text-black block bg-transparent">{formatCurrency(f.amount, selectedCurrency.symbol)}</span>
                      </div>
                    </div>

                    {/* Breakdown Box */}
                    <div className="bg-transparent p-2 rounded border border-black my-1 text-black min-w-0">
                      <span className="text-[9px] font-bold text-black block uppercase mb-1 bg-transparent">Denomination Breakdown:</span>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 bg-transparent text-[10.5px] font-mono font-bold text-black break-words [overflow-wrap:anywhere]">
                        {denominations.filter(denom => (alloc.notes[denom] || 0) > 0).map((denom, idx, arr) => {
                          const count = alloc.notes[denom] || 0;
                          return (
                            <span key={denom} className="whitespace-nowrap bg-transparent">
                              {selectedCurrency.symbol}{denom} × {count} = {formatCurrency(count * denom, selectedCurrency.symbol)}{idx < arr.length - 1 ? "   • " : ""}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    {/* Return lines */}
                    <div className="border-t border-dashed border-black pt-2 flex flex-wrap gap-x-6 gap-y-1 text-[11px] bg-transparent text-black">
                      <div className="flex items-center gap-1 bg-transparent">
                        <span className="font-semibold text-black bg-transparent">Number of undisbursed pensions:</span>
                        <span className="font-mono text-black bg-transparent">______</span>
                      </div>
                      <div className="flex items-center gap-1 bg-transparent">
                        <span className="font-semibold text-black bg-transparent">Returned amount:</span>
                        <span className="font-mono text-black bg-transparent">________________________</span>
                      </div>
                    </div>

                    {/* Signatures */}
                    <div className="grid grid-cols-2 gap-8 pt-5 text-[10px] bg-transparent text-black">
                      <div className="border-t border-black pt-1 text-center text-black font-bold bg-transparent">
                        Authorized Signatory
                      </div>
                      <div className="border-t border-black pt-1 text-center text-black font-bold bg-transparent">
                        Receiver's Signature
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ));
        })()}
      </div>
    </div>
  );
}
