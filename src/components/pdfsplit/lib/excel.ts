import ExcelJS from 'exceljs';
import { Requirement } from '../types';

export async function exportSentencesToExcel(sentences: Requirement[], columnOrder: string[], colWidths: Record<string, number>, filename: string = 'extracted_sentences.xlsx') {
  const colMap: Record<string, { header: string, key: string }> = {
    number: { header: 'No.', key: 'no' },
    serialNumber: { header: 'Serial Number', key: 'serialNumber' },
    reqId: { header: 'Req ID', key: 'id' },
    sentence: { header: 'Requirement (Sentence)', key: 'sentence' },
    translation: { header: 'Translation', key: 'translation' },
    parentId: { header: 'Parent ID', key: 'parentId' },
    status: { header: 'Status', key: 'status' },
    wbsGroup: { header: 'WBS Group', key: 'wbsGroup' },
    assignee: { header: 'Assignee', key: 'assignee' }
  };

  const workbook = new ExcelJS.Workbook();
  
  // Sentences Sheet
  const worksheet = workbook.addWorksheet('요구사항 명세서');
  worksheet.columns = columnOrder
    .filter(colId => colMap[colId])
    .map(colId => ({
      header: colMap[colId].header,
      key: colMap[colId].key,
      width: Math.max(10, (colWidths[colId] || 100) / 8)
    }));

  const getDepth = (req: Requirement, visited = new Set<string>()): number => {
    if (!req.parentId || visited.has(req.id)) return 0;
    visited.add(req.id);
    const parent = sentences.find(r => r.id === req.parentId);
    if (!parent) return 0;
    return 1 + getDepth(parent, visited);
  };

  let currentNo = '';
  sentences.forEach((req, index) => {
    if (req.no) {
      currentNo = req.no;
    }
    const depth = getDepth(req);
    worksheet.addRow({
      no: req.no || currentNo || '',
      serialNumber: req.serialNumber || '',
      id: req.reqId || req.id,
      status: req.status || '대기',
      sentence: req.text,
      translation: req.translatedText || '',
      parentId: req.parentId || '',
      wbsGroup: req.wbsGroup,
      assignee: req.assignee,
      depth: depth // Keep depth for styling
    });
  });

  const defaultFont = { name: 'HD Light', size: 10 };

  const headerRow = worksheet.getRow(1);
  headerRow.font = { ...defaultFont, bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF4F46E5' }
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1) {
      row.font = defaultFont;
      const req = sentences[rowNumber - 2];
      const reqDepth = getDepth(req);
      
      const alignCenter = { vertical: 'top', horizontal: 'center' } as const;
      const alignLeft = { vertical: 'top', horizontal: 'left' } as const;
      
      const setAlign = (key: string, alignment: any) => {
        const cell = row.getCell(key);
        if (cell) cell.alignment = alignment;
      };

      setAlign('no', alignCenter);
      setAlign('serialNumber', alignCenter);
      setAlign('id', alignLeft);
      setAlign('status', alignCenter);
      setAlign('sentence', { ...alignLeft, wrapText: true, indent: reqDepth * 2 });
      setAlign('translation', { ...alignLeft, wrapText: true, indent: reqDepth * 2 });
      setAlign('parentId', alignCenter);
      setAlign('wbsGroup', alignCenter);
      setAlign('assignee', alignCenter);
    }
  });

  // Dashboard Sheet
  const dashboardSheet = workbook.addWorksheet('대시보드');
  dashboardSheet.columns = [
    { header: '항목', key: 'item', width: 30 },
    { header: '수치 / 비율', key: 'value', width: 20 }
  ];

  const total = sentences.length;
  const assigned = sentences.filter(s => s.assignee).length;
  const completed = sentences.filter(s => s.status === '완료').length;
  const wbsAssigned = sentences.filter(s => s.wbsGroup).length;
  const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;
  const wbsCoverage = total > 0 ? Math.round((wbsAssigned / total) * 100) : 0;

  const dashboardData = [
    { item: '전체 요구사항 수', value: `${total} 건` },
    { item: '담당자 할당 수', value: `${assigned} 건` },
    { item: '완료된 항목 수', value: `${completed} 건` },
    { item: 'WBS 할당 수', value: `${wbsAssigned} 건` },
    { item: '전체 진행률 (완료율)', value: `${completionRate}%` },
    { item: 'WBS 커버리지', value: `${wbsCoverage}%` },
    { item: '', value: '' }, // Empty row separator
    { item: '[WBS 그룹별 진행상태]', value: '' }
  ];

  const wbsStats: Record<string, { total: number, completed: number }> = {};
  sentences.forEach(req => {
    const wbs = req.wbsGroup || '미분류';
    if (!wbsStats[wbs]) wbsStats[wbs] = { total: 0, completed: 0 };
    wbsStats[wbs].total++;
    if (req.status === '완료') wbsStats[wbs].completed++;
  });

  Object.entries(wbsStats).forEach(([wbs, stat]) => {
    const rate = stat.total > 0 ? Math.round((stat.completed / stat.total) * 100) : 0;
    dashboardData.push({
      item: `  - ${wbs}`,
      value: `${stat.completed} / ${stat.total} 건 (${rate}%)`
    });
  });

  dashboardData.forEach(data => dashboardSheet.addRow(data));
  
  const dbHeaderRow = dashboardSheet.getRow(1);
  dbHeaderRow.font = { ...defaultFont, bold: true, color: { argb: 'FFFFFFFF' } };
  dbHeaderRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F46E5' } };
  dbHeaderRow.alignment = { vertical: 'middle', horizontal: 'center' };

  dashboardSheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1) {
      row.font = defaultFont;
      const isHeader = String(row.getCell('item').value).startsWith('[');
      if (isHeader) {
        row.font = { ...defaultFont, bold: true };
      }
      row.getCell('item').alignment = { vertical: 'middle', horizontal: 'left' };
      row.getCell('value').alignment = { vertical: 'middle', horizontal: 'right' };
    }
  });

  const buffer = await workbook.xlsx.writeBuffer();

  try {
    const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
    if (isTauri) {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const { invoke } = await import('@tauri-apps/api/core');
      
      const filePath = await save({
        filters: [{
          name: 'Excel',
          extensions: ['xlsx']
        }],
        defaultPath: filename
      });

      if (filePath) {
        await invoke('save_file_direct', { path: filePath, data: Array.from(new Uint8Array(buffer)) });
        console.log('File saved via Tauri API to:', filePath);
      }
    } else {
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  } catch (err) {
    console.error('Failed to export:', err);
    throw err;
  }
}
