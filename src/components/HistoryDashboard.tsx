import React, { useState, useEffect } from 'react';
import { 
  Calendar, Download, TrendingUp, TrendingDown, Users, Banknote, 
  ArrowUpRight, ArrowDownRight, RefreshCw, Archive, Trash2, Eye, 
  FileText, PlusCircle, CheckCircle2, AlertCircle, BarChart3, Layers, Filter
} from 'lucide-react';
import { 
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, 
  CartesianGrid, Tooltip, Legend 
} from 'recharts';
import { jsPDF } from 'jspdf';
import { Currency, DistributionSummary, Functionary, PayoutAllocation, AllocationArchiveRecord, ArchivedFunctionaryAllocation } from '../types';
import { formatCurrency, formatDateDDMMYYYY } from '../utils';

interface HistoryDashboardProps {
  selectedCurrency: Currency;
  currentFunctionaries: Functionary[];
  currentSummary: DistributionSummary;
  isEquivalentMode: boolean;
  ensureAllDenominations: boolean;
  onRestoreFunctionaries: (functionaries: Functionary[]) => void;
}

// Default Sample Historical Months for demo & comparison if storage is empty
const getSampleHistoryRecords = (currencySymbol: string): AllocationArchiveRecord[] => [
  {
    id: '2026-05',
    monthYear: 'May 2026',
    timestamp: Date.now() - 60 * 24 * 60 * 60 * 1000,
    currencySymbol,
    totalDisbursed: 185000,
    totalTargetPayout: 185000,
    totalStaffCount: 14,
    totalPensionsCount: 18,
    strategyUsed: 'Equivalent Division',
    denominationBreakdown: { 500: 320, 200: 95, 100: 50, 50: 20, 20: 0, 10: 0, 5: 0 },
    functionaryAllocations: [
      { id: '1', name: 'Ramesh Kumar', amount: 25000, pensionCount: 2, notes: { 500: 44, 200: 10, 100: 10 }, status: 'fully_paid' },
      { id: '2', name: 'Suresh Patel', amount: 15000, pensionCount: 1, notes: { 500: 26, 200: 8, 100: 4 }, status: 'fully_paid' },
      { id: '3', name: 'Anil Verma', amount: 12000, pensionCount: 1, notes: { 500: 20, 200: 8, 100: 4 }, status: 'fully_paid' },
      { id: '4', name: 'Priya Sharma', amount: 18000, pensionCount: 2, notes: { 500: 32, 200: 8, 100: 4 }, status: 'fully_paid' },
      { id: '5', name: 'Sunita Reddy', amount: 10000, pensionCount: 1, notes: { 500: 18, 200: 4, 100: 2 }, status: 'fully_paid' },
      { id: '6', name: 'Vijay Singh', amount: 14000, pensionCount: 1, notes: { 500: 24, 200: 8, 100: 4 }, status: 'fully_paid' },
      { id: '7', name: 'Meena Gupta', amount: 11000, pensionCount: 1, notes: { 500: 18, 200: 8, 100: 4 }, status: 'fully_paid' },
      { id: '8', name: 'Kiran Rao', amount: 13000, pensionCount: 1, notes: { 500: 22, 200: 8, 100: 4 }, status: 'fully_paid' },
      { id: '9', name: 'Deepak Joshi', amount: 9000, pensionCount: 1, notes: { 500: 14, 200: 8, 100: 4 }, status: 'fully_paid' },
      { id: '10', name: 'Asha Bhat', amount: 16000, pensionCount: 2, notes: { 500: 28, 200: 8, 100: 4 }, status: 'fully_paid' },
    ],
    memo: 'May Monthly Staff Disbursal - Standard Roll',
  },
  {
    id: '2026-06',
    monthYear: 'June 2026',
    timestamp: Date.now() - 30 * 24 * 60 * 60 * 1000,
    currencySymbol,
    totalDisbursed: 202500,
    totalTargetPayout: 202500,
    totalStaffCount: 15,
    totalPensionsCount: 20,
    strategyUsed: 'Equivalent Division',
    denominationBreakdown: { 500: 350, 200: 110, 100: 55, 50: 0, 20: 0, 10: 0, 5: 0 },
    functionaryAllocations: [
      { id: '1', name: 'Ramesh Kumar', amount: 26000, pensionCount: 2, notes: { 500: 46, 200: 10, 100: 10 }, status: 'fully_paid' },
      { id: '2', name: 'Suresh Patel', amount: 15000, pensionCount: 1, notes: { 500: 26, 200: 8, 100: 4 }, status: 'fully_paid' },
      { id: '3', name: 'Anil Verma', amount: 12500, pensionCount: 1, notes: { 500: 21, 200: 8, 100: 4 }, status: 'fully_paid' },
      { id: '4', name: 'Priya Sharma', amount: 18000, pensionCount: 2, notes: { 500: 32, 200: 8, 100: 4 }, status: 'fully_paid' },
      { id: '5', name: 'Sunita Reddy', amount: 10500, pensionCount: 1, notes: { 500: 19, 200: 4, 100: 2 }, status: 'fully_paid' },
      { id: '6', name: 'Vijay Singh', amount: 14000, pensionCount: 1, notes: { 500: 24, 200: 8, 100: 4 }, status: 'fully_paid' },
      { id: '7', name: 'Meena Gupta', amount: 11500, pensionCount: 1, notes: { 500: 19, 200: 8, 100: 4 }, status: 'fully_paid' },
      { id: '8', name: 'Kiran Rao', amount: 13000, pensionCount: 1, notes: { 500: 22, 200: 8, 100: 4 }, status: 'fully_paid' },
      { id: '9', name: 'Deepak Joshi', amount: 9000, pensionCount: 1, notes: { 500: 14, 200: 8, 100: 4 }, status: 'fully_paid' },
      { id: '10', name: 'Asha Bhat', amount: 16000, pensionCount: 2, notes: { 500: 28, 200: 8, 100: 4 }, status: 'fully_paid' },
      { id: '11', name: 'Rajesh Nair', amount: 17500, pensionCount: 2, notes: { 500: 31, 200: 8, 100: 4 }, status: 'fully_paid' },
    ],
    memo: 'June Disbursal with summer allowance adjustments',
  }
];

export default function HistoryDashboard({
  selectedCurrency,
  currentFunctionaries,
  currentSummary,
  isEquivalentMode,
  ensureAllDenominations,
  onRestoreFunctionaries,
}: HistoryDashboardProps) {
  // Archive records state
  const [records, setRecords] = useState<AllocationArchiveRecord[]>(() => {
    try {
      const saved = localStorage.getItem('cash_dist_history_records');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn('Failed to parse history records from localStorage', e);
    }
    return getSampleHistoryRecords(selectedCurrency.symbol);
  });

  // Archive modal state
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [archiveMonthName, setArchiveMonthName] = useState(() => {
    const d = new Date();
    return d.toLocaleString('default', { month: 'long', year: 'numeric' });
  });
  const [archiveMemo, setArchiveMemo] = useState('');

  // Selected comparison months
  const [baseMonthId, setBaseMonthId] = useState<string>('');
  const [targetMonthId, setTargetMonthId] = useState<string>('');

  // View modal state
  const [selectedRecordForView, setSelectedRecordForView] = useState<AllocationArchiveRecord | null>(null);

  // Auto-save history records to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('cash_dist_history_records', JSON.stringify(records));
    } catch (e) {
      console.error('Failed to save history records', e);
    }
  }, [records]);

  // Set default comparative month choices when records load
  useEffect(() => {
    if (records.length >= 2) {
      setBaseMonthId(records[records.length - 2].id);
      setTargetMonthId(records[records.length - 1].id);
    } else if (records.length === 1) {
      setBaseMonthId(records[0].id);
      setTargetMonthId(records[0].id);
    }
  }, [records.length]);

  const currencySymbol = selectedCurrency.symbol;
  const pdfSym = currencySymbol === '₹' ? 'Rs.' : (currencySymbol.charCodeAt(0) > 127 ? selectedCurrency.code + ' ' : currencySymbol);

  const formatPdfCurrency = (amt: number) => {
    return formatCurrency(amt, currencySymbol).replace(currencySymbol, pdfSym);
  };

  // Helper to format clean month names without raw underscores or ugly suffixes
  const formatMonthDisplayName = (str?: string) => {
    if (!str) return '';
    return str.replace(/_/g, ' ');
  };

  // Custom responsive tooltip component for Recharts that never breaks mobile bounds
  const CustomChartTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-slate-900/95 border border-slate-700/80 p-2.5 rounded-xl text-white shadow-2xl max-w-[210px] sm:max-w-xs break-words text-xs backdrop-blur-md z-50 pointer-events-none">
          <p className="font-bold text-emerald-400 mb-1 border-b border-slate-800/80 pb-1 truncate">
            {formatMonthDisplayName(String(label || ''))}
          </p>
          {payload.map((entry: any, index: number) => (
            <div key={index} className="flex justify-between gap-2 items-center my-0.5 text-[11px]">
              <span className="text-slate-300 font-medium truncate max-w-[110px]" style={{ color: entry.color || '#34d399' }}>
                {formatMonthDisplayName(String(entry.name || ''))}:
              </span>
              <span className="font-mono font-bold text-white shrink-0">
                {typeof entry.value === 'number' && (entry.name?.includes('Cash') || entry.name?.includes('Disbursed') || entry.name?.includes('Total'))
                  ? `${currencySymbol}${entry.value.toLocaleString()}`
                  : entry.value}
              </span>
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  // Helper to snapshot active workspace into an Archive Record
  const handleArchiveCurrentMonth = () => {
    if (!archiveMonthName.trim()) {
      alert('Please enter a valid month/year label (e.g. "July 2026").');
      return;
    }

    // Build denomination breakdown of current allocated notes
    const denomBreakdown: Record<number, number> = {};
    selectedCurrency.denominations.forEach(d => { denomBreakdown[d] = 0; });

    const activeStaff = currentFunctionaries.filter(f => f.amount > 0);
    const archivedAllocations: ArchivedFunctionaryAllocation[] = activeStaff.map(f => {
      const alloc = currentSummary.allocations[f.id];
      const noteMap = alloc ? { ...alloc.notes } : {};
      
      // Sum notes for total breakdown
      Object.entries(noteMap).forEach(([dStr, count]) => {
        const d = Number(dStr);
        denomBreakdown[d] = (denomBreakdown[d] || 0) + (count || 0);
      });

      return {
        id: f.id,
        name: f.name,
        amount: f.amount,
        pensionCount: f.pensions || 1,
        notes: noteMap,
        status: alloc ? alloc.status : 'unpaid',
      };
    });

    const totalPensionsCount = activeStaff.reduce((sum, f) => sum + (f.pensions || 1), 0);

    const newRecord: AllocationArchiveRecord = {
      id: `record-${Date.now()}`,
      monthYear: archiveMonthName.trim(),
      timestamp: Date.now(),
      currencySymbol: selectedCurrency.symbol,
      totalDisbursed: currentSummary.totalAllocated,
      totalTargetPayout: currentSummary.totalTargetPayout,
      totalStaffCount: activeStaff.length,
      totalPensionsCount,
      strategyUsed: isEquivalentMode ? 'Equivalent Division' : 'Greedy Division',
      denominationBreakdown: denomBreakdown,
      functionaryAllocations: archivedAllocations,
      memo: archiveMemo.trim(),
    };

    setRecords(prev => [...prev, newRecord]);
    setShowArchiveModal(false);
    setArchiveMemo('');
    alert(`Successfully archived allocation for "${newRecord.monthYear}" into historical memory!`);
  };

  const handleDeleteRecord = (id: string, monthYear: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (window.confirm(`Are you sure you want to delete the archive for "${monthYear}"?`)) {
      setRecords(prev => prev.filter(r => r.id !== id));
      if (selectedRecordForView?.id === id) setSelectedRecordForView(null);
    }
  };

  // Base and Target month selection for comparative metrics
  const baseRecord = records.find(r => r.id === baseMonthId) || records[0];
  const targetRecord = records.find(r => r.id === targetMonthId) || records[records.length - 1];

  // Calculate Month-over-Month Differences
  const calcDiffs = () => {
    if (!baseRecord || !targetRecord) return null;

    const disbursedDiff = targetRecord.totalDisbursed - baseRecord.totalDisbursed;
    const disbursedPct = baseRecord.totalDisbursed > 0 ? (disbursedDiff / baseRecord.totalDisbursed) * 100 : 0;

    const staffDiff = targetRecord.totalStaffCount - baseRecord.totalStaffCount;
    const pensionsDiff = targetRecord.totalPensionsCount - baseRecord.totalPensionsCount;

    const baseAvg = baseRecord.totalStaffCount > 0 ? baseRecord.totalDisbursed / baseRecord.totalStaffCount : 0;
    const targetAvg = targetRecord.totalStaffCount > 0 ? targetRecord.totalDisbursed / targetRecord.totalStaffCount : 0;
    const avgDiff = targetAvg - baseAvg;

    // Staff level differences
    const staffMap: Record<string, {
      id: string;
      name: string;
      baseAmount: number;
      targetAmount: number;
      basePensions: number;
      targetPensions: number;
    }> = {};

    baseRecord.functionaryAllocations.forEach(f => {
      staffMap[f.name.toLowerCase()] = {
        id: f.id,
        name: f.name,
        baseAmount: f.amount,
        targetAmount: 0,
        basePensions: f.pensionCount,
        targetPensions: 0,
      };
    });

    targetRecord.functionaryAllocations.forEach(f => {
      const key = f.name.toLowerCase();
      if (staffMap[key]) {
        staffMap[key].targetAmount = f.amount;
        staffMap[key].targetPensions = f.pensionCount;
      } else {
        staffMap[key] = {
          id: f.id,
          name: f.name,
          baseAmount: 0,
          targetAmount: f.amount,
          basePensions: 0,
          targetPensions: f.pensionCount,
        };
      }
    });

    const staffDiffList = Object.values(staffMap).map(s => {
      const diffAmt = s.targetAmount - s.baseAmount;
      const pctChange = s.baseAmount > 0 ? (diffAmt / s.baseAmount) * 100 : 100;
      return {
        ...s,
        diffAmt,
        pctChange,
      };
    }).sort((a, b) => Math.abs(b.diffAmt) - Math.abs(a.diffAmt));

    // Denomination differences
    const allDenoms = Array.from(
      new Set([
        ...Object.keys(baseRecord.denominationBreakdown).map(Number),
        ...Object.keys(targetRecord.denominationBreakdown).map(Number),
        ...selectedCurrency.denominations,
      ])
    ).sort((a, b) => b - a);

    const denomDiffs = allDenoms.map(d => {
      const baseNotes = baseRecord.denominationBreakdown[d] || 0;
      const targetNotes = targetRecord.denominationBreakdown[d] || 0;
      return {
        denom: d,
        baseNotes,
        targetNotes,
        diffNotes: targetNotes - baseNotes,
        baseValue: baseNotes * d,
        targetValue: targetNotes * d,
        diffValue: (targetNotes - baseNotes) * d,
      };
    });

    return {
      disbursedDiff,
      disbursedPct,
      staffDiff,
      pensionsDiff,
      baseAvg,
      targetAvg,
      avgDiff,
      staffDiffList,
      denomDiffs,
    };
  };

  const diffs = calcDiffs();

  // Prepare chart data for Recharts
  const trendChartData = records.map(r => ({
    name: formatMonthDisplayName(r.monthYear),
    'Total Disbursed': r.totalDisbursed,
    'Staff Count': r.totalStaffCount,
  }));

  const baseLabel = formatMonthDisplayName(baseRecord?.monthYear) || 'Base';
  const targetLabel = formatMonthDisplayName(targetRecord?.monthYear) || 'Target';

  const denomChartData = selectedCurrency.denominations.map(d => ({
    denom: `${currencySymbol}${d}`,
    [baseLabel]: baseRecord?.denominationBreakdown[d] || 0,
    [targetLabel]: targetRecord?.denominationBreakdown[d] || 0,
  }));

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

  // Download Historical Comparative PDF Report
  const handleDownloadComparativePDF = () => {
    if (!baseRecord || !targetRecord || !diffs) return;

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    let pageNum = 1;
    let currY = 20;

    const drawCompHeader = () => {
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(15);
      doc.setTextColor(0, 0, 0);
      doc.text('HISTORICAL ALLOCATION & DIFFERENCE REPORT', 15, currY);

      doc.setFont('Helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(80, 80, 80);
      doc.text(`Comparative Period: ${baseRecord.monthYear} vs ${targetRecord.monthYear}`, 15, currY + 5.5);
      doc.text(`Generated: ${formatDateDDMMYYYY()}`, 15, currY + 10.5);

      if (pageNum > 1) {
        doc.setFont('Helvetica', 'bold');
        doc.text(`Page ${pageNum}`, 195, currY, { align: 'right' });
      }

      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.4);
      doc.line(15, currY + 14, 195, currY + 14);
      currY += 20;
    };

    drawCompHeader();

    // Executive Summary Box
    doc.setFillColor(245, 247, 250);
    doc.setDrawColor(200, 205, 215);
    doc.setLineWidth(0.3);
    doc.rect(15, currY, 180, 32, 'FD');
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(0, 0, 0);
    doc.text('MONTH-OVER-MONTH SUMMARY COMPARISON', 20, currY + 7);

    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Base Month (${baseRecord.monthYear}): ${formatPdfCurrency(baseRecord.totalDisbursed)} (${baseRecord.totalStaffCount} staff)`, 20, currY + 14);
    doc.text(`Target Month (${targetRecord.monthYear}): ${formatPdfCurrency(targetRecord.totalDisbursed)} (${targetRecord.totalStaffCount} staff)`, 20, currY + 20);

    const sign = diffs.disbursedDiff >= 0 ? '+' : '';
    doc.setFont('Helvetica', 'bold');
    doc.text(`Net Difference: ${sign}${formatPdfCurrency(diffs.disbursedDiff)} (${sign}${diffs.disbursedPct.toFixed(1)}%)`, 20, currY + 26);

    currY += 40;

    // Staff Variance Table Columns (Total width 180mm: 15 to 195)
    const colVar = {
      staff: 15,
      staffW: 55,
      base: 70,
      baseW: 36,
      target: 106,
      targetW: 36,
      diff: 142,
      diffW: 28,
      pct: 170,
      pctW: 25,
      totalW: 180,
    };

    const drawVarianceTableHeader = () => {
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(0, 0, 0);
      doc.text('STAFF PAYOUT VARIANCE TABLE', 15, currY);
      currY += 6;

      // Header box with strict perimeter and cell dividers
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.35);
      doc.rect(colVar.staff, currY, colVar.totalW, 8, 'FD');

      doc.line(colVar.base, currY, colVar.base, currY + 8);
      doc.line(colVar.target, currY, colVar.target, currY + 8);
      doc.line(colVar.diff, currY, colVar.diff, currY + 8);
      doc.line(colVar.pct, currY, colVar.pct, currY + 8);

      doc.setFontSize(8);
      doc.text('STAFF NAME', colVar.staff + 2.5, currY + 5.2);
      doc.text(baseRecord.monthYear.toUpperCase(), colVar.base + colVar.baseW - 2.5, currY + 5.2, { align: 'right' });
      doc.text(targetRecord.monthYear.toUpperCase(), colVar.target + colVar.targetW - 2.5, currY + 5.2, { align: 'right' });
      doc.text('VARIANCE', colVar.diff + colVar.diffW - 2.5, currY + 5.2, { align: 'right' });
      doc.text('% CHANGE', colVar.pct + colVar.pctW - 2.5, currY + 5.2, { align: 'right' });

      currY += 8;
    };

    drawVarianceTableHeader();

    diffs.staffDiffList.forEach(s => {
      const wrappedName = wrapTextStrict(doc, s.name || 'Unnamed', colVar.staffW - 5);
      const rowHeight = Math.max(8.0, wrappedName.length * 4.0 + 3.0);

      // Page boundary awareness
      if (currY + rowHeight > 268) {
        doc.addPage();
        pageNum++;
        currY = 20;
        drawCompHeader();
        drawVarianceTableHeader();
      }

      // Draw strict row box and vertical cell boundaries
      doc.setDrawColor(200, 205, 215);
      doc.setLineWidth(0.2);
      doc.rect(colVar.staff, currY, colVar.totalW, rowHeight);

      doc.line(colVar.base, currY, colVar.base, currY + rowHeight);
      doc.line(colVar.target, currY, colVar.target, currY + rowHeight);
      doc.line(colVar.diff, currY, colVar.diff, currY + rowHeight);
      doc.line(colVar.pct, currY, colVar.pct, currY + rowHeight);

      // Vertical centering reference for single-line numeric cells
      const midY = currY + (rowHeight / 2) + 1.2;

      // Col 1: Staff Name (Left-aligned, line-by-line wrapping)
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(0, 0, 0);
      let staffY = currY + 4.5;
      wrappedName.forEach((line: string) => {
        doc.text(line, colVar.staff + 2.5, staffY);
        staffY += 3.8;
      });

      // Col 2: Base Month (Right-aligned, centered vertically)
      doc.setFont('Helvetica', 'normal');
      doc.text(formatPdfCurrency(s.baseAmount), colVar.base + colVar.baseW - 2.5, midY, { align: 'right' });

      // Col 3: Target Month (Right-aligned, centered vertically)
      doc.text(formatPdfCurrency(s.targetAmount), colVar.target + colVar.targetW - 2.5, midY, { align: 'right' });

      // Col 4: Variance & Col 5: % Change (Right-aligned, centered vertically)
      const vSign = s.diffAmt >= 0 ? '+' : '';
      if (s.diffAmt > 0) doc.setTextColor(20, 120, 70);
      else if (s.diffAmt < 0) doc.setTextColor(190, 40, 40);
      else doc.setTextColor(80, 80, 80);
      doc.text(`${vSign}${formatPdfCurrency(s.diffAmt)}`, colVar.diff + colVar.diffW - 2.5, midY, { align: 'right' });
      doc.text(`${vSign}${s.pctChange.toFixed(1)}%`, colVar.pct + colVar.pctW - 2.5, midY, { align: 'right' });
      doc.setTextColor(0, 0, 0);

      currY += rowHeight;
    });

    // Denomination Shift Section
    currY += 8;
    if (currY + 40 > 268) {
      doc.addPage();
      pageNum++;
      currY = 20;
      drawCompHeader();
    }

    const colDenom = {
      denom: 15,
      denomW: 45,
      base: 60,
      baseW: 45,
      target: 105,
      targetW: 45,
      diff: 150,
      diffW: 45,
      totalW: 180,
    };

    const drawDenomShiftHeader = () => {
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(0, 0, 0);
      doc.text('DENOMINATION NOTE MIX SHIFT', 15, currY);
      currY += 6;

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.35);
      doc.rect(colDenom.denom, currY, colDenom.totalW, 8, 'FD');

      doc.line(colDenom.base, currY, colDenom.base, currY + 8);
      doc.line(colDenom.target, currY, colDenom.target, currY + 8);
      doc.line(colDenom.diff, currY, colDenom.diff, currY + 8);

      doc.setFontSize(8);
      doc.text('DENOMINATION', colDenom.denom + 2.5, currY + 5.2);
      doc.text(`${baseRecord.monthYear} (NOTES)`, colDenom.base + colDenom.baseW - 2.5, currY + 5.2, { align: 'right' });
      doc.text(`${targetRecord.monthYear} (NOTES)`, colDenom.target + colDenom.targetW - 2.5, currY + 5.2, { align: 'right' });
      doc.text('NOTE DIFFERENCE', colDenom.diff + colDenom.diffW - 2.5, currY + 5.2, { align: 'right' });

      currY += 8;
    };

    drawDenomShiftHeader();

    diffs.denomDiffs.forEach(d => {
      const rowHeight = 7.5;
      if (currY + rowHeight > 268) {
        doc.addPage();
        pageNum++;
        currY = 20;
        drawCompHeader();
        drawDenomShiftHeader();
      }

      doc.setDrawColor(200, 205, 215);
      doc.setLineWidth(0.2);
      doc.rect(colDenom.denom, currY, colDenom.totalW, rowHeight);

      doc.line(colDenom.base, currY, colDenom.base, currY + rowHeight);
      doc.line(colDenom.target, currY, colDenom.target, currY + rowHeight);
      doc.line(colDenom.diff, currY, colDenom.diff, currY + rowHeight);

      const midY = currY + 4.8;
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(`${pdfSym} ${d.denom}`, colDenom.denom + 2.5, midY);

      doc.setFont('Helvetica', 'normal');
      doc.text(`${d.baseNotes} notes`, colDenom.base + colDenom.baseW - 2.5, midY, { align: 'right' });
      doc.text(`${d.targetNotes} notes`, colDenom.target + colDenom.targetW - 2.5, midY, { align: 'right' });

      const nSign = d.diffNotes >= 0 ? '+' : '';
      if (d.diffNotes > 0) doc.setTextColor(20, 120, 70);
      else if (d.diffNotes < 0) doc.setTextColor(190, 40, 40);
      else doc.setTextColor(80, 80, 80);
      doc.text(`${nSign}${d.diffNotes} notes`, colDenom.diff + colDenom.diffW - 2.5, midY, { align: 'right' });
      doc.setTextColor(0, 0, 0);

      currY += rowHeight;
    });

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
      doc.text('Cash Distribution System • Historical Variance Report', 15, 290.5);
      doc.setFont('Helvetica', 'bold');
      doc.text(`Page ${p} of ${totalPages}`, 195, 290.5, { align: 'right' });
    }

    doc.save(`Cash_Allocation_Difference_Report_${baseRecord.monthYear.replace(/\s+/g, '_')}_vs_${targetRecord.monthYear.replace(/\s+/g, '_')}.pdf`);
  };

  // Download Single Archived Month PDF
  const handleDownloadSingleMonthPDF = (record: AllocationArchiveRecord) => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    let pageNum = 1;
    let currY = 20;

    const drawSingleHeader = () => {
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(15);
      doc.setTextColor(0, 0, 0);
      doc.text(`MONTHLY CASH DISTRIBUTION LEDGER - ${record.monthYear.toUpperCase()}`, 15, currY);

      doc.setFont('Helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(80, 80, 80);
      doc.text(`Archived Date: ${new Date(record.timestamp).toLocaleDateString()}`, 15, currY + 5.5);
      doc.text(`Allocation Strategy: ${record.strategyUsed}`, 15, currY + 10.5);

      if (pageNum > 1) {
        doc.setFont('Helvetica', 'bold');
        doc.text(`Page ${pageNum}`, 195, currY, { align: 'right' });
      }

      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.4);
      doc.line(15, currY + 14, 195, currY + 14);
      currY += 20;
    };

    drawSingleHeader();

    // Totals Banner
    doc.setFillColor(240, 249, 245);
    doc.setDrawColor(180, 220, 200);
    doc.setLineWidth(0.3);
    doc.rect(15, currY, 180, 20, 'FD');
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);
    doc.text(`Total Disbursed: ${formatPdfCurrency(record.totalDisbursed)}`, 20, currY + 8);
    doc.text(`Staff Count: ${record.totalStaffCount} members`, 90, currY + 8);
    doc.text(`Total Pensions: ${record.totalPensionsCount}`, 150, currY + 8);

    currY += 28;

    // Table Columns: 15 to 195 (180mm)
    const colSingle = {
      staff: 15,
      staffW: 50,
      pensions: 65,
      pensionsW: 15,
      amount: 80,
      amountW: 30,
      breakdown: 110,
      breakdownW: 85,
      totalW: 180,
    };

    const drawSingleTableHeader = () => {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.35);
      doc.rect(colSingle.staff, currY, colSingle.totalW, 8, 'FD');

      doc.line(colSingle.pensions, currY, colSingle.pensions, currY + 8);
      doc.line(colSingle.amount, currY, colSingle.amount, currY + 8);
      doc.line(colSingle.breakdown, currY, colSingle.breakdown, currY + 8);

      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(0, 0, 0);
      doc.text('STAFF / FUNCTIONARY', colSingle.staff + 2.5, currY + 5.2);
      doc.text('PENSIONS', colSingle.pensions + colSingle.pensionsW / 2, currY + 5.2, { align: 'center' });
      doc.text('AMOUNT PAID', colSingle.amount + colSingle.amountW - 2.5, currY + 5.2, { align: 'right' });
      doc.text('DENOMINATION BREAKDOWN', colSingle.breakdown + 2.5, currY + 5.2);

      currY += 8;
    };

    drawSingleTableHeader();

    record.functionaryAllocations.forEach(f => {
      const notesParts = Object.entries(f.notes)
        .filter(([_, count]) => count > 0)
        .sort((a, b) => Number(b[0]) - Number(a[0]))
        .map(([denom, count]) => `${pdfSym}${denom}×${count}`);

      const notesStr = notesParts.join('  ') || 'None';

      const wrappedName = wrapTextStrict(doc, f.name || 'Unnamed', colSingle.staffW - 5);
      const wrappedBreakdown = wrapTextStrict(doc, notesStr, colSingle.breakdownW - 5);

      const maxLines = Math.max(wrappedName.length, wrappedBreakdown.length, 1);
      const rowHeight = Math.max(8.0, maxLines * 4.0 + 3.0);

      if (currY + rowHeight > 268) {
        doc.addPage();
        pageNum++;
        currY = 20;
        drawSingleHeader();
        drawSingleTableHeader();
      }

      doc.setDrawColor(200, 205, 215);
      doc.setLineWidth(0.2);
      doc.rect(colSingle.staff, currY, colSingle.totalW, rowHeight);

      doc.line(colSingle.pensions, currY, colSingle.pensions, currY + rowHeight);
      doc.line(colSingle.amount, currY, colSingle.amount, currY + rowHeight);
      doc.line(colSingle.breakdown, currY, colSingle.breakdown, currY + rowHeight);

      const midY = currY + (rowHeight / 2) + 1.2;

      // Col 1: Staff Name (Left-aligned, wrapped)
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(0, 0, 0);
      let staffY = currY + 4.5;
      wrappedName.forEach((line: string) => {
        doc.text(line, colSingle.staff + 2.5, staffY);
        staffY += 3.8;
      });

      // Col 2: Pensions (Centered horizontally and vertically)
      doc.setFont('Helvetica', 'normal');
      doc.text(`${f.pensionCount}`, colSingle.pensions + colSingle.pensionsW / 2, midY, { align: 'center' });

      // Col 3: Amount Paid (Right-aligned horizontally, centered vertically)
      doc.setFont('Helvetica', 'bold');
      doc.text(formatPdfCurrency(f.amount), colSingle.amount + colSingle.amountW - 2.5, midY, { align: 'right' });

      // Col 4: Breakdown (Left-aligned, wrapped)
      doc.setFont('Helvetica', 'normal');
      doc.setFontSize(7.5);
      let bdY = currY + 4.5;
      wrappedBreakdown.forEach((line: string) => {
        doc.text(line, colSingle.breakdown + 2.5, bdY);
        bdY += 3.8;
      });

      currY += rowHeight;
    });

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
      doc.text(`Cash Distribution System • Archived Ledger (${record.monthYear})`, 15, 290.5);
      doc.setFont('Helvetica', 'bold');
      doc.text(`Page ${p} of ${totalPages}`, 195, 290.5, { align: 'right' });
    }

    doc.save(`Archived_Cash_Distribution_${record.monthYear.replace(/\s+/g, '_')}.pdf`);
  };

  return (
    <div className="space-y-6 sm:space-y-8 w-full max-w-full min-w-0 overflow-x-hidden" id="history-dashboard-root">
      
      {/* 1. Header & Actions Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4 min-w-0 max-w-full">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold text-xs uppercase tracking-wider">
            <Archive className="w-4 h-4 shrink-0" />
            <span>Persistent Historical Archive & Analytics</span>
          </div>
          <h2 className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white font-display mt-1 tracking-tight">
            Monthly Distribution History & Difference Dashboard
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Compare monthly allocations, analyze denomination shifts, identify variances, and download formal PDF reports.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 w-full md:w-auto shrink-0">
          <button
            onClick={() => setShowArchiveModal(true)}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer w-full sm:w-auto text-center"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span>Archive Current Month ({currencySymbol}{currentSummary.totalAllocated.toLocaleString()})</span>
          </button>

          {diffs && (
            <button
              onClick={handleDownloadComparativePDF}
              className="flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer border border-slate-700 w-full sm:w-auto text-center"
            >
              <Download className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Download MoM PDF Report</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Month Selector & MoM Comparative Metric Cards */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-6 shadow-xl space-y-5 sm:space-y-6 w-full max-w-full min-w-0 overflow-hidden">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-slate-800 pb-4 sm:pb-5 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 bg-emerald-500/20 text-emerald-400 rounded-xl border border-emerald-500/30 shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-bold font-display text-white truncate">Month-over-Month Comparative Analytics</h3>
              <p className="text-xs text-slate-400 truncate">Select base and target historical months to analyze differences</p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3 bg-slate-800/80 p-2.5 sm:p-2 rounded-xl border border-slate-700 w-full lg:w-auto min-w-0 max-w-full">
            <div className="flex items-center gap-1.5 text-xs text-slate-300 font-semibold px-1 shrink-0">
              <Filter className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Compare:</span>
            </div>

            <div className="flex flex-col xs:flex-row sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto min-w-0 max-w-full">
              <select
                value={baseMonthId}
                onChange={(e) => setBaseMonthId(e.target.value)}
                className="bg-slate-900 text-white text-xs font-bold px-3 py-2 sm:py-1.5 rounded-lg border border-slate-700 focus:outline-none focus:border-emerald-500 w-full sm:w-auto min-w-0 max-w-full truncate cursor-pointer"
              >
                {records.map(r => (
                  <option key={r.id} value={r.id}>{formatMonthDisplayName(r.monthYear)} (Base)</option>
                ))}
              </select>

              <span className="text-xs text-slate-400 font-bold shrink-0 text-center">vs</span>

              <select
                value={targetMonthId}
                onChange={(e) => setTargetMonthId(e.target.value)}
                className="bg-slate-900 text-white text-xs font-bold px-3 py-2 sm:py-1.5 rounded-lg border border-slate-700 focus:outline-none focus:border-emerald-500 w-full sm:w-auto min-w-0 max-w-full truncate cursor-pointer"
              >
                {records.map(r => (
                  <option key={r.id} value={r.id}>{formatMonthDisplayName(r.monthYear)} (Target)</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Top MoM Difference Stat Badges */}
        {diffs && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 min-w-0 max-w-full">
            {/* Stat 1: Total Disbursed Diff */}
            <div className="bg-slate-800/60 border border-slate-700/80 rounded-xl p-3.5 sm:p-4 space-y-2 min-w-0">
              <span className="text-xs font-semibold text-slate-400 block truncate">Total Cash Disbursed</span>
              <div className="flex items-baseline justify-between gap-2 flex-wrap min-w-0">
                <span className="text-xl sm:text-2xl font-black text-white font-display truncate max-w-full">
                  {currencySymbol}{targetRecord.totalDisbursed.toLocaleString()}
                </span>
                <span className={`inline-flex items-center text-[11px] sm:text-xs font-bold px-2 py-0.5 rounded-full shrink-0 ${diffs.disbursedDiff >= 0 ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'}`}>
                  {diffs.disbursedDiff >= 0 ? <ArrowUpRight className="w-3.5 h-3.5 mr-0.5 shrink-0" /> : <ArrowDownRight className="w-3.5 h-3.5 mr-0.5 shrink-0" />}
                  {diffs.disbursedDiff >= 0 ? '+' : ''}{diffs.disbursedPct.toFixed(1)}%
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Diff vs {formatMonthDisplayName(baseRecord.monthYear)}: <strong className={diffs.disbursedDiff >= 0 ? 'text-emerald-400' : 'text-rose-400'}>{diffs.disbursedDiff >= 0 ? '+' : ''}{currencySymbol}{diffs.disbursedDiff.toLocaleString()}</strong>
              </p>
            </div>

            {/* Stat 2: Active Staff Diff */}
            <div className="bg-slate-800/60 border border-slate-700/80 rounded-xl p-3.5 sm:p-4 space-y-2 min-w-0">
              <span className="text-xs font-semibold text-slate-400 block truncate">Staff Count</span>
              <div className="flex items-baseline justify-between gap-2 flex-wrap min-w-0">
                <span className="text-xl sm:text-2xl font-black text-white font-display truncate">
                  {targetRecord.totalStaffCount} Members
                </span>
                <span className={`inline-flex items-center text-[11px] sm:text-xs font-bold px-2 py-0.5 rounded-full shrink-0 ${diffs.staffDiff >= 0 ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'}`}>
                  {diffs.staffDiff >= 0 ? '+' : ''}{diffs.staffDiff} Staff
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Base ({formatMonthDisplayName(baseRecord.monthYear)}): {baseRecord.totalStaffCount} staff
              </p>
            </div>

            {/* Stat 3: Avg Payout per Staff */}
            <div className="bg-slate-800/60 border border-slate-700/80 rounded-xl p-3.5 sm:p-4 space-y-2 min-w-0">
              <span className="text-xs font-semibold text-slate-400 block truncate">Avg Payout / Staff</span>
              <div className="flex items-baseline justify-between gap-2 flex-wrap min-w-0">
                <span className="text-xl sm:text-2xl font-black text-white font-display truncate">
                  {currencySymbol}{Math.round(diffs.targetAvg).toLocaleString()}
                </span>
                <span className={`inline-flex items-center text-[11px] sm:text-xs font-bold px-2 py-0.5 rounded-full shrink-0 ${diffs.avgDiff >= 0 ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'}`}>
                  {diffs.avgDiff >= 0 ? '+' : ''}{currencySymbol}{Math.round(diffs.avgDiff).toLocaleString()}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Base Avg: {currencySymbol}{Math.round(diffs.baseAvg).toLocaleString()}
              </p>
            </div>

            {/* Stat 4: Strategy & Pension Count */}
            <div className="bg-slate-800/60 border border-slate-700/80 rounded-xl p-3.5 sm:p-4 space-y-2 min-w-0">
              <span className="text-xs font-semibold text-slate-400 block truncate">Pensions & Strategy</span>
              <div className="flex items-baseline justify-between gap-2 flex-wrap min-w-0">
                <span className="text-xl sm:text-2xl font-black text-emerald-400 font-display truncate">
                  {targetRecord.totalPensionsCount} Shares
                </span>
                <span className="text-[10px] sm:text-[11px] bg-slate-700 text-slate-300 font-bold px-2 py-0.5 rounded truncate max-w-[120px]">
                  {targetRecord.strategyUsed}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Pensions Delta: {diffs.pensionsDiff >= 0 ? '+' : ''}{diffs.pensionsDiff} shares
              </p>
            </div>
          </div>
        )}
      </div>

      {/* 3. Interactive Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 min-w-0 max-w-full">
        {/* Chart A: Multi-Month Allocation Growth Trend */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4 min-w-0 max-w-full overflow-hidden">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1 sm:gap-2 min-w-0">
            <h3 className="text-base font-bold text-slate-900 dark:text-white font-display flex items-center gap-2 truncate">
              <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Disbursed Cash & Staff Count Trend</span>
            </h3>
            <span className="text-xs text-slate-500 font-medium shrink-0">{records.length} Archived Months</span>
          </div>

          <div className="h-56 sm:h-64 w-full pt-2 min-w-0 max-w-full overflow-hidden relative">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorCash" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.8}/>
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" opacity={0.2} />
                <XAxis 
                  dataKey="name" 
                  stroke="#94a3b8" 
                  fontSize={10} 
                  tickLine={false} 
                  interval="preserveStartEnd"
                  tickFormatter={(val: string) => val ? (val.length > 10 ? val.substring(0, 8) + '…' : val) : ''}
                />
                <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                <Tooltip 
                  content={<CustomChartTooltip />}
                  wrapperStyle={{ zIndex: 100 }}
                />
                <Area type="monotone" dataKey="Total Disbursed" stroke="#10b981" strokeWidth={3} fillOpacity={1} fill="url(#colorCash)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart B: Denomination Note Mix Shift Bar Chart */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4 min-w-0 max-w-full overflow-hidden">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1 sm:gap-2 min-w-0">
            <h3 className="text-base font-bold text-slate-900 dark:text-white font-display flex items-center gap-2 truncate">
              <Layers className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              <span>Denomination Note Count Comparison</span>
            </h3>
            <span className="text-xs text-slate-500 font-medium truncate shrink-0">
              {formatMonthDisplayName(baseRecord?.monthYear)} vs {formatMonthDisplayName(targetRecord?.monthYear)}
            </span>
          </div>

          <div className="h-56 sm:h-64 w-full pt-2 min-w-0 max-w-full overflow-hidden relative">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={denomChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" opacity={0.2} />
                <XAxis dataKey="denom" stroke="#94a3b8" fontSize={10} tickLine={false} interval={0} />
                <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                <Tooltip 
                  content={<CustomChartTooltip />}
                  wrapperStyle={{ zIndex: 100 }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '4px' }} />
                <Bar dataKey={baseLabel} fill="#64748b" radius={[6, 6, 0, 0]} />
                <Bar dataKey={targetLabel} fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 4. Staff-level Variance & Difference Table */}
      {diffs && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden space-y-0 min-w-0 max-w-full">
          <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-900/50 min-w-0">
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-white font-display flex items-center gap-2 truncate">
                <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Staff Payout Variance Ledger ({formatMonthDisplayName(baseRecord.monthYear)} vs {formatMonthDisplayName(targetRecord.monthYear)})</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Detailed individual payout differences, pension changes, and variance percentages</p>
            </div>
            
            <button
              onClick={handleDownloadComparativePDF}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 text-xs font-bold rounded-lg transition-all cursor-pointer border border-emerald-200 dark:border-emerald-800/60 w-full sm:w-auto shrink-0"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Export Variance PDF</span>
            </button>
          </div>

          <div className="overflow-x-auto min-w-0 max-w-full p-4 sm:p-6 pt-0 sm:pt-0">
            <div className="border-2 border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden mt-4">
              <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300 border-collapse table-fixed min-w-[640px]">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold uppercase tracking-wider text-[10px] border-b-2 border-slate-300 dark:border-slate-700">
                  <tr>
                    <th className="py-3 px-3.5 w-[26%] border-r border-slate-300 dark:border-slate-700">Staff Member</th>
                    <th className="py-3 px-3 text-right w-[15%] border-r border-slate-300 dark:border-slate-700">{formatMonthDisplayName(baseRecord.monthYear)} Payout</th>
                    <th className="py-3 px-3 text-right w-[15%] border-r border-slate-300 dark:border-slate-700">{formatMonthDisplayName(targetRecord.monthYear)} Payout</th>
                    <th className="py-3 px-3 text-right w-[16%] border-r border-slate-300 dark:border-slate-700">Variance ({currencySymbol})</th>
                    <th className="py-3 px-3 text-right w-[13%] border-r border-slate-300 dark:border-slate-700">% Change</th>
                    <th className="py-3 px-3 text-center w-[15%]">Pension Shift</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {diffs.staffDiffList.map((s, idx) => {
                    const isNew = s.baseAmount === 0;
                    const isRemoved = s.targetAmount === 0;

                    return (
                      <tr key={idx} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors border-b border-slate-200 dark:border-slate-800">
                        <td className="py-3 px-3.5 font-bold text-slate-900 dark:text-white border-r border-slate-200 dark:border-slate-800 break-words [overflow-wrap:anywhere] min-w-0 align-top">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            <span className="break-words [overflow-wrap:anywhere]">{s.name}</span>
                            {isNew && (
                              <span className="text-[9px] bg-emerald-100 text-emerald-800 font-extrabold px-1.5 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300 shrink-0">
                                New Staff
                              </span>
                            )}
                            {isRemoved && (
                              <span className="text-[9px] bg-rose-100 text-rose-800 font-extrabold px-1.5 py-0.5 rounded-full dark:bg-rose-950 dark:text-rose-300 shrink-0">
                                Removed
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right font-medium border-r border-slate-200 dark:border-slate-800 whitespace-nowrap align-top font-mono">
                          {s.baseAmount > 0 ? `${currencySymbol}${s.baseAmount.toLocaleString()}` : '—'}
                        </td>

                        <td className="py-3 px-3 text-right font-bold text-slate-900 dark:text-white border-r border-slate-200 dark:border-slate-800 whitespace-nowrap align-top font-mono">
                          {s.targetAmount > 0 ? `${currencySymbol}${s.targetAmount.toLocaleString()}` : '—'}
                        </td>

                        <td className={`py-3 px-3 text-right font-extrabold border-r border-slate-200 dark:border-slate-800 whitespace-nowrap align-top font-mono ${s.diffAmt > 0 ? 'text-emerald-600 dark:text-emerald-400' : s.diffAmt < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500'}`}>
                          {s.diffAmt > 0 ? '+' : ''}{currencySymbol}{s.diffAmt.toLocaleString()}
                        </td>

                        <td className="py-3 px-3 text-right font-bold border-r border-slate-200 dark:border-slate-800 whitespace-nowrap align-top font-mono">
                          <span className={`inline-block px-1.5 py-0.5 rounded text-[10.5px] ${s.diffAmt > 0 ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : s.diffAmt < 0 ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400'}`}>
                            {s.diffAmt > 0 ? '+' : ''}{s.pctChange.toFixed(1)}%
                          </span>
                        </td>

                        <td className="py-3 px-3 text-center font-semibold text-slate-500 whitespace-nowrap align-top font-mono">
                          {s.basePensions} → {s.targetPensions} ({s.targetPensions - s.basePensions >= 0 ? '+' : ''}{s.targetPensions - s.basePensions})
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 5. Complete Archived Monthly Records Directory */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden space-y-0 min-w-0 max-w-full">
        <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-900/50 min-w-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 dark:text-white font-display flex items-center gap-2 truncate">
              <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Archived Monthly Distribution Records ({records.length})</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">All saved allocation snapshots kept permanently in local memory</p>
          </div>

          <button
            onClick={() => setShowArchiveModal(true)}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer w-full sm:w-auto shrink-0"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span>Archive Active Allocation</span>
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {records.map((rec) => (
            <div key={rec.id} className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors min-w-0">
              <div className="space-y-1 w-full sm:w-auto min-w-0">
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                  <h4 className="text-base font-bold text-slate-900 dark:text-white font-display truncate">{formatMonthDisplayName(rec.monthYear)}</h4>
                  <span className="text-[11px] bg-emerald-100 text-emerald-800 font-extrabold px-2 py-0.5 rounded-md dark:bg-emerald-950 dark:text-emerald-300 shrink-0">
                    {rec.strategyUsed}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Archived on {new Date(rec.timestamp).toLocaleDateString()} • {rec.totalStaffCount} staff members • {rec.totalPensionsCount} pensions
                </p>
                {rec.memo && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 italic bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md inline-block mt-1 max-w-full break-words">
                    "{rec.memo}"
                  </p>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between sm:justify-end gap-3 w-full sm:w-auto pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800">
                <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto gap-1">
                  <span className="text-xs text-slate-400 font-medium block">Total Disbursed:</span>
                  <span className="text-lg font-black text-slate-900 dark:text-white font-display">
                    {rec.currencySymbol}{rec.totalDisbursed.toLocaleString()}
                  </span>
                </div>

                <div className="flex items-center justify-end gap-1.5 border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800 pt-2 sm:pt-0 sm:pl-3 w-full sm:w-auto">
                  <button
                    onClick={() => setSelectedRecordForView(rec)}
                    className="p-2.5 sm:p-2 bg-slate-100 dark:bg-slate-800 sm:bg-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg transition-colors cursor-pointer flex-1 sm:flex-initial flex items-center justify-center"
                    title="View Full Monthly Ledger"
                  >
                    <Eye className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => handleDownloadSingleMonthPDF(rec)}
                    className="p-2.5 sm:p-2 bg-emerald-50 dark:bg-emerald-950/60 sm:bg-transparent text-emerald-600 hover:text-emerald-800 dark:text-emerald-400 rounded-lg transition-colors cursor-pointer flex-1 sm:flex-initial flex items-center justify-center"
                    title="Download Month PDF Report"
                  >
                    <Download className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => {
                      if (window.confirm(`Restore functionary staff list from "${rec.monthYear}" into your current workspace?`)) {
                        const restoredList: Functionary[] = rec.functionaryAllocations.map(f => ({
                          id: f.id,
                          name: f.name,
                          amount: f.amount,
                          pensions: f.pensionCount,
                        }));
                        onRestoreFunctionaries(restoredList);
                        alert(`Restored ${restoredList.length} staff members from ${rec.monthYear} to workspace.`);
                      }
                    }}
                    className="p-2.5 sm:p-2 bg-indigo-50 dark:bg-indigo-950/60 sm:bg-transparent text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 rounded-lg transition-colors cursor-pointer flex-1 sm:flex-initial flex items-center justify-center"
                    title="Load Staff List into Workspace"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>

                  <button
                    onClick={(e) => handleDeleteRecord(rec.id, rec.monthYear, e)}
                    className="p-2.5 sm:p-2 bg-rose-50 dark:bg-rose-950/60 sm:bg-transparent text-rose-500 hover:text-rose-700 rounded-lg transition-colors cursor-pointer flex-1 sm:flex-initial flex items-center justify-center"
                    title="Delete Archive Record"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Modal 1: Save Archive Current Month Dialog */}
      {showArchiveModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4 sm:space-y-5 my-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white font-display flex items-center gap-2">
                <Archive className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Archive Current Month Allocation</span>
              </h3>
              <button 
                onClick={() => setShowArchiveModal(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer text-lg font-bold p-1"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Save a permanent snapshot of the current workspace calculations ({currencySymbol}{currentSummary.totalAllocated.toLocaleString()} across {currentFunctionaries.filter(f => f.amount > 0).length} staff members).
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Month / Year Label
                </label>
                <input
                  type="text"
                  value={archiveMonthName}
                  onChange={(e) => setArchiveMonthName(e.target.value)}
                  placeholder="e.g. July 2026"
                  className="w-full text-sm font-semibold px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:border-emerald-500 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Optional Notes / Memo
                </label>
                <textarea
                  value={archiveMemo}
                  onChange={(e) => setArchiveMemo(e.target.value)}
                  placeholder="e.g. Special festive bonus included for senior staff..."
                  rows={3}
                  className="w-full text-xs px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:border-emerald-500 dark:text-white"
                />
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2">
              <button
                onClick={() => setShowArchiveModal(false)}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleArchiveCurrentMonth}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-md cursor-pointer"
              >
                Confirm & Archive Snapshot
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: View Single Month Full Record Inspection Modal */}
      {selectedRecordForView && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-3xl w-full p-4 sm:p-6 shadow-2xl space-y-4 sm:space-y-5 my-auto max-h-[90vh] flex flex-col">
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 pb-3 gap-2">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white font-display">
                  Archived Ledger: {selectedRecordForView.monthYear}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedRecordForView.currencySymbol}{selectedRecordForView.totalDisbursed.toLocaleString()} disbursed using {selectedRecordForView.strategyUsed}
                </p>
              </div>
              <button 
                onClick={() => setSelectedRecordForView(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer text-lg font-bold p-1"
              >
                ✕
              </button>
            </div>

            <div className="overflow-y-auto space-y-4 pr-1">
              {/* Denomination count summary bar */}
              <div className="bg-slate-50 dark:bg-slate-800/60 p-3 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-700/80 space-y-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 block">Denomination Notes Used</span>
                <div className="flex flex-wrap gap-1.5 sm:gap-2">
                  {Object.entries(selectedRecordForView.denominationBreakdown)
                    .map(([d, c]) => [d, Number(c)] as [string, number])
                    .filter(([_, count]) => count > 0)
                    .sort((a, b) => Number(b[0]) - Number(a[0]))
                    .map(([denom, count]) => (
                      <span key={denom} className="text-[11px] sm:text-xs bg-white dark:bg-slate-900 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-slate-800 dark:text-slate-200">
                        {selectedRecordForView.currencySymbol}{denom}: <strong>{count} notes</strong> ({selectedRecordForView.currencySymbol}{(Number(denom) * count).toLocaleString()})
                      </span>
                    ))}
                </div>
              </div>

              {/* Staff table with strict table boundaries and fixed columns */}
              <div className="overflow-x-auto min-w-0 max-w-full">
                <div className="border-2 border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300 border-collapse table-fixed min-w-[520px]">
                    <thead className="bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-300 uppercase text-[10px] border-b-2 border-slate-300 dark:border-slate-700">
                      <tr>
                        <th className="py-2.5 px-3 w-[28%] border-r border-slate-300 dark:border-slate-700">Staff Member</th>
                        <th className="py-2.5 px-2.5 text-center w-[12%] border-r border-slate-300 dark:border-slate-700">Pensions</th>
                        <th className="py-2.5 px-3 text-right w-[18%] border-r border-slate-300 dark:border-slate-700">Amount</th>
                        <th className="py-2.5 px-3 w-[42%]">Denominations Allocated</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {selectedRecordForView.functionaryAllocations.map((f) => (
                        <tr key={f.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800">
                          <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white border-r border-slate-200 dark:border-slate-800 break-words [overflow-wrap:anywhere] min-w-0 align-top">
                            <span className="break-words [overflow-wrap:anywhere]">{f.name}</span>
                          </td>
                          <td className="py-2.5 px-2.5 text-center font-medium border-r border-slate-200 dark:border-slate-800 align-top font-mono">
                            {f.pensionCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold border-r border-slate-200 dark:border-slate-800 align-top whitespace-nowrap font-mono text-slate-900 dark:text-white">
                            {selectedRecordForView.currencySymbol}{f.amount.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 align-top break-words [overflow-wrap:anywhere] min-w-0">
                            <div className="flex flex-wrap gap-1 items-center">
                              {Object.entries(f.notes)
                                .map(([d, c]) => [d, Number(c)] as [string, number])
                                .filter(([_, count]) => count > 0)
                                .sort((a, b) => Number(b[0]) - Number(a[0]))
                                .map(([d, count]) => (
                                  <span key={d} className="text-[10px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 whitespace-nowrap">
                                    {selectedRecordForView.currencySymbol}{d}×{count}
                                  </span>
                                ))}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => setSelectedRecordForView(null)}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-xl cursor-pointer w-full sm:w-auto text-center"
              >
                Close
              </button>

              <button
                onClick={() => handleDownloadSingleMonthPDF(selectedRecordForView)}
                className="flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer w-full sm:w-auto"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Download PDF Ledger</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
