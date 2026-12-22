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
        staffWidth: 48,
        pensions: 63,
        pensionsWidth: 16,
        target: 79,
        targetWidth: 26,
        allocated: 105,
        allocatedWidth: 27,
        breakdown: 132,
        breakdownWidth: 63,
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
          ? activeDenoms.map(denom => `${pdfSym}${denom}×${alloc.notes[denom]}`).join(' , ')
          : 'None';
        
        // Strict word wrap with cell boundary enforcement
        const wrappedName = wrapTextStrict(doc, f.name || 'Unnamed', colX.staffWidth - 5);
        const wrappedNotes = f.notes ? wrapTextStrict(doc, 'Note: ' + f.notes, colX.staffWidth - 5) : [];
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
          .map(denom => `${pdfSym}${denom}×${summary.leftoverNotes[denom]}`);

        const leftoverDetails = `Denominations in drawer: ${leftoverParts.join(', ')}`;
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
    csvContent += `Functionary Name,No of Pensions,Target Payout,Allocated Payout,Status,${denominations.map(d => `${selectedCurrency.code} ${d}`).join(',')}\n`;

    functionaries.forEach(f => {
      const alloc = summary.allocations[f.id];
      if (!alloc) return;
      const rowNotes = denominations.map(d => alloc.notes[d] || 0).join(',');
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
          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs dark:border-slate-800 transition-all hover:shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider block font-display dark:text-slate-400">
                  Target Payout Total
                </span>
                <span className="w-2 h-2 rounded-full bg-indigo-500" />
              </div>
              <span className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-display mt-2 block">
                {formatCurrency(totalPayout, selectedCurrency.symbol)}
              </span>
            </div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold mt-2 block font-sans pt-2 border-t border-slate-100 dark:border-slate-800/80">
              Requested by {functionaries.length} staff
            </span>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs dark:border-slate-800 transition-all hover:shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider block font-display dark:text-slate-400">
                  Allocated Cash
                </span>
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
              </div>
              <span className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 font-display mt-2 block">
                {formatCurrency(summary.totalAllocated, selectedCurrency.symbol)}
              </span>
            </div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold mt-2 block font-sans flex items-center gap-1 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <CheckCircle2 className="w-3 h-3 text-emerald-500 inline shrink-0" />
              {totalPayout > 0 ? `${Math.round((summary.totalAllocated / totalPayout) * 100)}% Fulfilled` : '0%'}
            </span>
          </div>

          {!isUnlimited ? (
            <>
              <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs dark:border-slate-800 transition-all hover:shadow-sm flex flex-col justify-between" id="metric-leftover-card">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider block font-display dark:text-slate-400">
                      Leftover in Drawer
                    </span>
                    <span className={`w-2 h-2 rounded-full ${summary.unallocatedCash > 0 ? 'bg-amber-500 ring-4 ring-amber-500/20' : 'bg-slate-300 dark:bg-slate-700'}`} />
                  </div>
                  <div className="flex items-baseline justify-between gap-1 mt-2">
                    <span className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-display block">
                      {formatCurrency(summary.unallocatedCash, selectedCurrency.symbol)}
                    </span>
                    {totalLeftoverNotes > 0 && (
                      <span className="text-[11px] font-extrabold font-mono text-amber-600 dark:text-amber-400">
                        {totalLeftoverNotes} {totalLeftoverNotes === 1 ? 'note' : 'notes'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  {leftoverDenoms.length > 0 ? (
                    <div>
                      <div className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                        <span>Denominations Left:</span>
                        <span className="text-slate-400 dark:text-slate-500 font-sans font-semibold">
                          {leftoverDenoms.length} {leftoverDenoms.length === 1 ? 'type' : 'types'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-0.5 custom-scrollbar">
                        {leftoverDenoms.map(denom => {
                          const count = summary.leftoverNotes[denom] || 0;
                          const denomTotal = count * denom;
                          return (
                            <div
                              key={denom}
                              title={`${count} bill${count > 1 ? 's' : ''} of ${selectedCurrency.symbol}${denom} = ${formatCurrency(denomTotal, selectedCurrency.symbol)}`}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black font-mono border transition-all ${getBillColor(denom)}`}
                            >
                              <span>{selectedCurrency.symbol}{denom}</span>
                              <span className="opacity-40 font-sans font-bold text-[9px]">×</span>
                              <span>{count}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400 dark:text-slate-500 py-0.5">
                      <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                      <span>0 notes left • All cash allocated</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs dark:border-slate-800 transition-all hover:shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider block font-display dark:text-slate-400">
                      Cash Shortfall
                    </span>
                    <span className={`w-2 h-2 rounded-full ${summary.unpaidPayout > 0 ? 'bg-rose-500 animate-pulse' : 'bg-slate-300 dark:bg-slate-700'}`} />
                  </div>
                  <span className={`text-xl sm:text-2xl font-black font-display mt-2 block ${summary.unpaidPayout > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400 dark:text-slate-500'}`}>
                    {formatCurrency(summary.unpaidPayout, selectedCurrency.symbol)}
                  </span>
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold mt-2 block font-sans pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  {summary.unpaidPayout > 0 ? 'Unsatisfied payout total' : 'All target payouts covered'}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="bg-gradient-to-br from-indigo-50 to-violet-50 p-4 sm:p-5 rounded-2xl border border-indigo-100 dark:from-slate-900 dark:to-slate-950 dark:border-slate-800 col-span-2 flex flex-col justify-center shadow-xs">
                <span className="text-[10px] font-extrabold text-indigo-700 uppercase tracking-wider block font-display dark:text-indigo-400">
                  Perfect Change Mode Active
                </span>
                <span className="text-sm font-black text-slate-900 dark:text-white font-display mt-1 block">
                  Unlimited Cash Reserves Enabled
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold mt-0.5 block font-sans">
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
                <div key={denom} className="bg-white/10 border border-white/20 rounded-xl p-3 flex flex-col justify-between backdrop-blur-xs dark:bg-slate-900/40 dark:border-slate-800">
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
                  className="bg-white dark:bg-slate-900/90 rounded-xl p-3 border border-amber-200/70 dark:border-slate-800 shadow-3xs flex flex-col items-center justify-center text-center transition-all hover:border-amber-300 dark:hover:border-slate-700"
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
      <div className="bg-white dark:bg-slate-900/90 rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-sm dark:border-slate-800 min-w-0 max-w-full overflow-hidden transition-all" id="breakdown-details-card">
        {/* Header toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="font-display font-extrabold text-slate-900 dark:text-white text-base tracking-tight">Staff Payout Breakdown</h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
              Review and adjust notes assigned using <b>{isEquivalentMode ? 'Equivalent Division' : 'Greedy Division'}</b>{ensureAllDenominations ? ' with ' : ''}<b>{ensureAllDenominations ? 'Variety Mode' : ''}</b>.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap no-print">
            {hasAnyOverrides && (
              <button
                onClick={onClearOverrides}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold border border-rose-200 transition-all cursor-pointer shadow-3xs dark:bg-rose-950/40 dark:hover:bg-rose-900/50 dark:text-rose-300 dark:border-rose-900/60"
                id="reset-overrides-btn"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reset Adjustments
              </button>
            )}
            <button
              onClick={handleCopyText}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 transition-all cursor-pointer shadow-3xs dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 dark:text-slate-200"
              id="copy-report-btn"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-600 dark:text-emerald-400">Copied!</span>
                </>
              ) : (
                <>
                  <Clipboard className="w-3.5 h-3.5 text-indigo-500" />
                  Copy Summary
                </>
              )}
            </button>
            <button
              onClick={handleExportCSV}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 transition-all cursor-pointer shadow-3xs dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 dark:text-slate-200"
              id="export-csv-btn"
            >
              <Download className="w-3.5 h-3.5 text-indigo-500" />
              CSV Export
            </button>
            <button
              onClick={handleDownloadPDF}
              disabled={isGeneratingPDF}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold shadow-3xs transition-all cursor-pointer ${
                isGeneratingPDF
                  ? 'bg-amber-100 border border-amber-200 text-amber-800 cursor-not-allowed dark:bg-amber-950/40 dark:border-amber-900/40 dark:text-amber-300'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white'
              }`}
              id="download-pdf-btn"
            >
              <Download className={`w-3.5 h-3.5 ${isGeneratingPDF ? 'animate-bounce' : 'text-white'}`} />
              {isGeneratingPDF ? pdfProgress : 'Download PDF'}
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-3xs transition-all cursor-pointer dark:bg-rose-700 dark:hover:bg-rose-600"
              id="print-slips-btn"
            >
              <Printer className="w-3.5 h-3.5 text-rose-150" />
              Print Receipts
            </button>
          </div>
        </div>

        {/* Functionary Row List */}
        <div className="space-y-3" id="functionary-allocations-list">
          {functionaries.filter(f => f.amount > 0).map(f => {
            const alloc = summary.allocations[f.id];
            if (!alloc) return null;

            const isExpanded = expandedRow === f.id;
            const isOverridden = !!manualOverrides[f.id];
            
            // Generate bill tokens for fast preview
            const billTokens: React.ReactNode[] = [];
            denominations.forEach(denom => {
              const count = alloc.notes[denom] || 0;
              if (count > 0) {
                billTokens.push(
                  <div
                    key={denom}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-black font-mono border ${getBillColor(denom)}`}
                  >
                    <span>{selectedCurrency.symbol}{denom}</span>
                    <span className="opacity-40 font-sans font-bold">×</span>
                    <span>{count}</span>
                  </div>
                );
              }
            });

            return (
              <div
                key={f.id}
                className={`border rounded-2xl transition-all ${
                  isExpanded
                    ? 'border-rose-200 bg-gradient-to-br from-rose-50/40 to-amber-50/20 shadow-2xs dark:border-rose-900/60 dark:from-slate-850 dark:to-slate-900/70'
                    : 'border-rose-100/60 bg-white/85 hover:bg-white/95 shadow-3xs dark:border-slate-800 dark:bg-slate-900/80 dark:hover:bg-slate-900'
                }`}
                id={`alloc-card-${f.id}`}
              >
                {/* Collapsed view summary */}
                <div
                  onClick={() => toggleRowExpansion(f.id)}
                  className="flex flex-col md:flex-row md:items-center justify-between p-4 gap-3 cursor-pointer select-none"
                >
                  <div className="flex items-center gap-3">
                    {/* Status indicator */}
                    <div>
                      {alloc.status === 'fully_paid' ? (
                        <div className="w-2.5 h-2.5 bg-emerald-500 rounded-full" title="Fully Paid" />
                      ) : alloc.status === 'partially_paid' ? (
                        <div className="w-2.5 h-2.5 bg-amber-500 rounded-full" title="Partially Paid" />
                      ) : alloc.status === 'overpaid' ? (
                        <div className="w-2.5 h-2.5 bg-violet-500 rounded-full" title="Overpaid" />
                      ) : (
                        <div className="w-2.5 h-2.5 bg-rose-500 rounded-full" title="Unpaid" />
                      )}
                    </div>

                    <div className="min-w-0 max-w-full">
                      <h4 className="text-xs font-bold text-rose-950 dark:text-white flex items-center gap-1.5 font-display flex-wrap break-words [overflow-wrap:anywhere]">
                        <span className="break-words [overflow-wrap:anywhere]">{f.name}</span>
                        {isOverridden && (
                          <span className="inline-flex items-center gap-0.5 text-[9px] font-black bg-amber-150 text-amber-900 px-2 py-0.5 rounded-full border border-amber-200 shadow-3xs dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900/60 shrink-0">
                            <Lock className="w-2.5 h-2.5 text-amber-750 dark:text-amber-400" /> Customized
                          </span>
                        )}
                      </h4>
                      {f.notes && (
                        <p className="text-[10px] text-amber-700/90 dark:text-amber-400/90 font-bold italic mt-0.5 max-w-sm sm:max-w-md break-words [overflow-wrap:anywhere]">
                          📝 Notes: {f.notes}
                        </p>
                      )}
                      <div className="text-[10px] text-rose-600/70 dark:text-slate-400 mt-0.5 flex gap-2 font-semibold">
                        <span>Pensions: <b className="text-rose-900 dark:text-rose-450 font-mono">{f.pensions || 1}</b></span>
                        <span>•</span>
                        <span>Target: <b className="text-rose-900 dark:text-rose-450 font-mono">{formatCurrency(f.amount, selectedCurrency.symbol)}</b></span>
                        <span>•</span>
                        <span>Paid: <b className={alloc.status === 'fully_paid' ? 'text-emerald-600 dark:text-emerald-450 font-mono font-bold' : 'text-rose-900 dark:text-rose-450 font-mono'}>{formatCurrency(alloc.allocatedAmount, selectedCurrency.symbol)}</b></span>
                      </div>
                    </div>
                  </div>

                  {/* Notes List Tokens */}
                  <div className="flex-1 md:max-w-md lg:max-w-xl flex flex-wrap gap-1.5 items-center md:justify-end">
                    {billTokens.length > 0 ? billTokens : <span className="text-[10px] text-rose-400 dark:text-rose-500 font-bold">No notes allocated</span>}
                  </div>

                  {/* Expand button */}
                  <div className="flex items-center gap-2 no-print">
                    <button className="text-xs font-bold text-rose-700 hover:text-rose-900 hover:bg-rose-50/50 transition-all px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 shadow-3xs cursor-pointer dark:bg-slate-850 dark:border-slate-700 dark:text-slate-300 dark:hover:text-slate-100">
                      {isExpanded ? 'Collapse' : 'Adjust'}
                    </button>
                    {isExpanded ? <ChevronUp className="w-4 h-4 text-rose-400 dark:text-rose-500" /> : <ChevronDown className="w-4 h-4 text-rose-400 dark:text-rose-500" />}
                  </div>
                </div>

                {/* Expanded adjustment form */}
                {isExpanded && (
                  <div className="px-4 pb-5 pt-3 border-t border-rose-100 bg-rose-50/20 rounded-b-2xl no-print dark:border-slate-800 dark:bg-slate-950/20">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-1">
                        <Sliders className="w-3.5 h-3.5 text-rose-500 dark:text-rose-405" />
                        <span className="text-xs font-extrabold text-rose-900 dark:text-white font-display">Denomination Tuning:</span>
                      </div>
                      <div className="text-xs font-bold text-rose-950 dark:text-slate-300">
                        <span className="text-rose-600/70 dark:text-slate-450 font-medium">Payout Status:</span>{' '}
                        {alloc.allocatedAmount === f.amount ? (
                          <span className="text-emerald-700 dark:text-emerald-300 font-extrabold bg-emerald-50 dark:bg-emerald-950/45 px-2.5 py-1 rounded-lg border border-emerald-100 dark:border-emerald-900/55">
                            Perfect Match
                          </span>
                        ) : alloc.allocatedAmount > f.amount ? (
                          <span className="text-rose-700 dark:text-rose-300 font-extrabold bg-rose-50 dark:bg-rose-950/45 px-2.5 py-1 rounded-lg border border-rose-150 dark:border-rose-900/55">
                            Over-allocated (+{formatCurrency(alloc.allocatedAmount - f.amount, selectedCurrency.symbol)})
                          </span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-300 font-extrabold bg-amber-50 dark:bg-amber-950/45 px-2.5 py-1 rounded-lg border border-amber-150 dark:border-amber-900/55">
                            Shortfall (-{formatCurrency(f.amount - alloc.allocatedAmount, selectedCurrency.symbol)})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-9 gap-2">
                      {denominations.map(denom => {
                        const count = alloc.notes[denom] || 0;
                        return (
                          <div key={denom} className="bg-white p-2 rounded-xl border border-rose-100 flex flex-col items-center dark:bg-slate-900 dark:border-slate-800">
                            <span className="text-[10px] font-bold text-rose-500/80 dark:text-rose-400/85 mb-1 font-mono">
                              {selectedCurrency.symbol}{denom}
                            </span>
                            <input
                              type="number"
                              min="0"
                              value={count || ''}
                              placeholder="0"
                              onChange={e => handleOverrideNoteChange(f.id, denom, e.target.value)}
                              className="w-full text-center px-1 py-1 text-xs font-mono font-black border border-rose-100 dark:border-slate-800 rounded-md focus:outline-none focus:border-rose-500 dark:focus:border-rose-700 bg-rose-50/20 dark:bg-slate-950 text-rose-950 dark:text-white"
                            />
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between mt-4 text-[10px] text-rose-600/80 dark:text-slate-400 border-t border-rose-100 dark:border-slate-800 pt-3 font-semibold">
                      <p>
                        💡 Adjust counts manually to customize the bills. 
                        This locks this user's allocation and auto-recalculates all other staff payouts using the remaining drawer.
                      </p>
                      {isOverridden && (
                        <button
                          onClick={() => onUpdateOverride(f.id, null)}
                          className="text-rose-600 dark:text-rose-400 font-bold hover:text-rose-800 dark:hover:text-rose-300 underline cursor-pointer"
                        >
                          Unlock & Reset to Auto
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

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
                <th className="py-2.5 px-3 w-[27%] text-black border-r border-black">Staff / Functionary</th>
                <th className="py-2.5 px-2 text-center w-[8%] text-black border-r border-black">Pensions</th>
                <th className="py-2.5 px-3 text-right w-[14%] text-black border-r border-black">Target Share</th>
                <th className="py-2.5 px-3 text-right w-[15%] text-black border-r border-black">Allocated Amt</th>
                <th className="py-2.5 px-3 text-left w-[36%] text-black">Denomination Breakdown</th>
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
                              {selectedCurrency.symbol}{denom}×{count}{idx < activeDenoms.length - 1 ? " ," : ""}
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
                  {' '}({denominations.filter(d => (summary.leftoverNotes[d] || 0) > 0).map(d => `${selectedCurrency.symbol}${d}×${summary.leftoverNotes[d]}`).join(', ')})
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
