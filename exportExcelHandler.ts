import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';

// Helper for Excel color conversion
const hexToArgb = (hex?: string, defaultArgb = "FF2B427D") => {
  if (!hex || hex === "transparent" || hex === "") return defaultArgb;
  let clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    clean = clean.split("").map((c) => c + c).join("");
  }
  if (clean.length === 6) {
    return "FF" + clean.toUpperCase();
  }
  if (clean.length === 8) {
    return clean.toUpperCase();
  }
  return defaultArgb;
};

const convertAppFormulaToExcel = (
  formula: string,
  cols: any[],
  rowIndex: number,
  sheetObj: any
): string | null => {
  if (!formula || typeof formula !== "string") return null;
  let trimmed = formula.trim();
  if (!trimmed) return null;

  if (/SUMIFS|LOOKUP/i.test(trimmed)) return null;

  const colMap = new Map<string, string>();
  cols.forEach((c, idx) => {
    const letter = sheetObj.getColumn(idx + 1).letter;
    if (c.label) {
      colMap.set(c.label.replace(/\s+/g, "").toLowerCase(), letter);
    }
    if (c.id) {
      colMap.set(c.id.replace(/\s+/g, "").toLowerCase(), letter);
    }
  });

  const titleLetter = colMap.get("title") || "B";
  colMap.set("제목", titleLetter);
  colMap.set("요구사항명칭", titleLetter);
  colMap.set("마감일", colMap.get("duedate") || "");
  colMap.set("기한", colMap.get("duedate") || "");
  colMap.set("상태", colMap.get("status") || "");
  colMap.set("우선순위", colMap.get("priority") || "");

  let canConvert = true;
  let excelForm = trimmed.replace(/\[([\s\S]+?)\]/g, (_, colName) => {
    const key = colName.replace(/\s+/g, "").toLowerCase();
    const letter = colMap.get(key);
    if (!letter) {
      canConvert = false;
      return `[${colName}]`;
    }
    return `${letter}${rowIndex}`;
  });

  if (!canConvert) return null;

  excelForm = excelForm
    .replace(/\bedate\s*\(/gi, "EDATE(")
    .replace(/\badd_months\s*\(/gi, "EDATE(")
    .replace(/\bdate_add\s*\(/gi, "EDATE(")
    .replace(/\bdateadd\s*\(/gi, "EDATE(")
    .replace(/\beomonth\s*\(/gi, "EOMONTH(")
    .replace(/\b날짜더하기\s*\(/gi, "EDATE(")
    .replace(/\b개월더하기\s*\(/gi, "EDATE(")
    .replace(/\b월더하기\s*\(/gi, "EDATE(")
    .replace(/\bsum\s*\(/gi, "SUM(")
    .replace(/\baverage\s*\(/gi, "AVERAGE(")
    .replace(/\bround\s*\(/gi, "ROUND(")
    .replace(/\babs\s*\(/gi, "ABS(")
    .replace(/\bmax\s*\(/gi, "MAX(")
    .replace(/\bmin\s*\(/gi, "MIN(")
    .replace(/\bif\s*\(/gi, "IF(")
    .replace(/===?/g, "=")
    .replace(/!==?/g, "<>");

  if (
    /[a-zA-Z_]\w*\s*\./.test(excelForm) ||
    /\b(req|function|return|let|const|var|GET_VAL|boundSUMIFS|boundLOOKUP|console|window|Math)\b/i.test(
      excelForm
    ) ||
    /=>|\{|\}/.test(excelForm)
  ) {
    return null;
  }

  if (excelForm.startsWith("=")) {
    excelForm = excelForm.slice(1);
  }

  return excelForm.trim();
};

export const handleExportExcel = async (req: any, res: any, serverConfigPath: string) => {
  try {
    const { columns, requirements, exchangeRates = { KRW: 1, USD: 1400, EUR: 1500 } } = req.body;
    
    // Read config
    let config: any = {};
    if (fs.existsSync(serverConfigPath)) {
       config = JSON.parse(fs.readFileSync(serverConfigPath, 'utf-8'));
    }
    
    const workbook = new ExcelJS.Workbook();
    (workbook as any).properties = {
      ...((workbook as any).properties || {}),
      sharedWorkbook: true,
      allowMultiUserEditing: true,
      defaultFontName: 'Pretendard',
      defaultFontSize: 11,
    };
    const sheet = workbook.addWorksheet('요구사항 관리', {
      views: [{ state: 'frozen', xSplit: 0, ySplit: 6 }]
    });

    const colCount = columns.length;
    const lastColLetter = sheet.getColumn(colCount).letter;

    // 1. 문서 메타 정보 및 타이틀 대시보드
    sheet.getRow(1).height = 40;
    sheet.mergeCells(`A1:${lastColLetter}1`);
    const titleCell = sheet.getCell('A1');
    titleCell.value = '요구조건 분석 (Requirements Dashboard)';
    titleCell.font = { name: 'Pretendard', size: 18, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
    titleCell.fill = {
      type: 'gradient',
      gradient: 'angle',
      degree: 90,
      stops: [
        { position: 0, color: { argb: 'FF465FA0' } },
        { position: 1, color: { argb: 'FF1E2D5D' } }
      ]
    };

    // 2-3행: I~K 열이 없을 수도 있으므로 (colCount >= 3) 끝에서 3개
    if (colCount >= 3) {
      const startLetter = sheet.getColumn(colCount - 2).letter;
      sheet.mergeCells(`${startLetter}2:${lastColLetter}2`);
      sheet.mergeCells(`${startLetter}3:${lastColLetter}3`);
      
      const meta1 = sheet.getCell(`${startLetter}2`);
      
      const doneCount = requirements.filter((r:any) => r.status === 'DONE' || r.status === '완료').length;
      const progress = Math.round((doneCount / (requirements.length || 1)) * 100) || 0;
      
      meta1.value = `완료(진행) 현황 표시: ${progress}%`;
      meta1.font = { name: 'Pretendard', size: 11, color: { argb: 'FF3B82F6' }, bold: true };
      meta1.alignment = { horizontal: 'right', vertical: 'middle' };

      const meta2 = sheet.getCell(`${startLetter}3`);
      const warningCount = requirements.filter((r:any) => r.status === 'TODO' || r.status === 'IN_PROGRESS' || r.status === '대기중' || r.status === '진행중').length;
      meta2.value = `주의 / 미완료 내역 분석: ${warningCount}건`;
      meta2.font = { name: 'Pretendard', size: 11, color: { argb: 'FFEF4444' }, bold: true };
      meta2.alignment = { horizontal: 'right', vertical: 'middle' };
    }

    // 5-6행 헤더 준비
    const headerRow5 = sheet.getRow(5);
    const headerRow6 = sheet.getRow(6);
    headerRow5.height = 26;
    headerRow6.height = 28;
    
    let currentGroup: string | undefined = undefined;
    let groupStartIdx = -1;

    columns.forEach((col: any, index: number) => {
      const cell5 = headerRow5.getCell(index + 1);
      const cell6 = headerRow6.getCell(index + 1);

      const colBorderArgb = col.borderColor && col.borderColor !== 'transparent'
        ? hexToArgb(col.borderColor)
        : null;
      const colBgArgb = col.backgroundColor && col.backgroundColor !== 'transparent'
        ? hexToArgb(col.backgroundColor)
        : null;

      if (col.groupName) {
        cell5.value = col.groupName;
        cell6.value = col.label;

        const groupCols = columns.filter((c: any) => c.groupName === col.groupName);
        const groupBg = groupCols[0]?.groupBg;
        const groupBorderColor = groupCols.find(
          (c: any) => c.groupBorderColor && c.groupBorderColor !== 'transparent'
        )?.groupBorderColor;
        const groupBorderArgb = groupBorderColor
          ? hexToArgb(groupBorderColor)
          : 'FF4F46E5';

        // Row 5: 상위 그룹 헤더
        if (groupBg && groupBg !== 'transparent') {
          cell5.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: hexToArgb(groupBg) },
          };
        } else {
          cell5.fill = {
            type: 'gradient',
            gradient: 'angle',
            degree: 90,
            stops: [
              { position: 0, color: { argb: 'FF3730A3' } },
              { position: 1, color: { argb: 'FF1E1B4B' } },
            ],
          };
        }
        cell5.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Pretendard', size: 12 };
        cell5.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell5.border = {
          top: { style: 'medium', color: { argb: groupBorderArgb } },
          bottom: { style: 'medium', color: { argb: groupBorderArgb } },
          left: { style: 'thin', color: { argb: groupBorderArgb } },
          right: { style: 'thin', color: { argb: groupBorderArgb } },
        };

        // Row 6: 하위 열 헤더
        if (colBgArgb) {
          cell6.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: colBgArgb },
          };
        } else {
          cell6.fill = {
            type: 'gradient',
            gradient: 'angle',
            degree: 90,
            stops: [
              { position: 0, color: { argb: 'FF2B427D' } },
              { position: 1, color: { argb: 'FF1E2D5D' } },
            ],
          };
        }
        cell6.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Pretendard', size: 12 };
        cell6.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell6.border = {
          top: { style: 'medium', color: { argb: groupBorderArgb } },
          bottom: { style: 'medium', color: { argb: colBorderArgb || 'FF2B427D' } },
          left: { style: colBorderArgb ? 'medium' : 'thin', color: { argb: colBorderArgb || groupBorderArgb } },
          right: { style: colBorderArgb ? 'medium' : 'thin', color: { argb: colBorderArgb || groupBorderArgb } },
        };
      } else {
        cell5.value = col.label;
        cell6.value = col.label;

        if (colBgArgb) {
          cell5.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: colBgArgb },
          };
          cell6.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: colBgArgb },
          };
        } else {
          cell5.fill = {
            type: 'gradient',
            gradient: 'angle',
            degree: 90,
            stops: [
              { position: 0, color: { argb: 'FF465FA0' } },
              { position: 1, color: { argb: 'FF2B427D' } },
            ],
          };
          cell6.fill = {
            type: 'gradient',
            gradient: 'angle',
            degree: 90,
            stops: [
              { position: 0, color: { argb: 'FF2B427D' } },
              { position: 1, color: { argb: 'FF1E2D5D' } },
            ],
          };
        }

        cell5.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Pretendard', size: 12 };
        cell6.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Pretendard', size: 12 };
        cell5.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell6.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

        const borderStyle = colBorderArgb ? 'medium' : 'medium';
        const borderHex = colBorderArgb || 'FF2B427D';
        cell5.border = {
          top: { style: borderStyle, color: { argb: borderHex } },
          left: { style: borderStyle, color: { argb: borderHex } },
          right: { style: borderStyle, color: { argb: borderHex } },
          bottom: { style: 'thin', color: { argb: borderHex } },
        };
        cell6.border = {
          bottom: { style: borderStyle, color: { argb: borderHex } },
          left: { style: borderStyle, color: { argb: borderHex } },
          right: { style: borderStyle, color: { argb: borderHex } },
          top: { style: 'thin', color: { argb: borderHex } },
        };
      }

      sheet.getColumn(index + 1).width = Math.max(14, (col.width || 150) / 7.2);
    });

    const finalizeGroupBorders = (startIdx: number, endIdx: number, groupName: string) => {
      const groupCols = columns.filter((c: any) => c.groupName === groupName);
      const groupBorderColor = groupCols.find(
        (c: any) => c.groupBorderColor && c.groupBorderColor !== 'transparent'
      )?.groupBorderColor;
      const groupBorderArgb = groupBorderColor
        ? hexToArgb(groupBorderColor)
        : 'FF4F46E5';

      const startLetter = sheet.getColumn(startIdx + 1).letter;
      const endLetter = sheet.getColumn(endIdx).letter;
      if (startIdx + 1 < endIdx) {
        sheet.mergeCells(`${startLetter}5:${endLetter}5`);
      }

      for (let c = startIdx + 1; c <= endIdx; c++) {
        const c5 = headerRow5.getCell(c);
        const c6 = headerRow6.getCell(c);
        c5.border = {
          top: { style: 'medium', color: { argb: groupBorderArgb } },
          bottom: { style: 'medium', color: { argb: groupBorderArgb } },
          left: c === startIdx + 1 ? { style: 'medium', color: { argb: groupBorderArgb } } : { style: 'thin', color: { argb: groupBorderArgb } },
          right: c === endIdx ? { style: 'medium', color: { argb: groupBorderArgb } } : { style: 'thin', color: { argb: groupBorderArgb } },
        };
        c6.border = {
          ...c6.border,
          left: c === startIdx + 1 ? { style: 'medium', color: { argb: groupBorderArgb } } : c6.border.left,
          right: c === endIdx ? { style: 'medium', color: { argb: groupBorderArgb } } : c6.border.right,
          top: { style: 'medium', color: { argb: groupBorderArgb } },
        };
      }
    };

    columns.forEach((col: any, index: number) => {
      if (col.groupName) {
        if (col.groupName !== currentGroup) {
          if (currentGroup && groupStartIdx !== -1) {
            finalizeGroupBorders(groupStartIdx, index, currentGroup);
          }
          currentGroup = col.groupName;
          groupStartIdx = index;
        }
      } else {
        if (currentGroup && groupStartIdx !== -1) {
          finalizeGroupBorders(groupStartIdx, index, currentGroup);
          currentGroup = undefined;
          groupStartIdx = -1;
        }
        const cell5 = headerRow5.getCell(index + 1);
        const cell6 = headerRow6.getCell(index + 1);
        sheet.mergeCells(`${cell5.address}:${cell6.address}`);
      }
    });
    if (currentGroup && groupStartIdx !== -1) {
      finalizeGroupBorders(groupStartIdx, columns.length, currentGroup);
    }

    sheet.autoFilter = `A6:${lastColLetter}6`;

    // 3. 데이터 삽입 및 스타일적용
    requirements.forEach((req: any, i: number) => {
      const rowIndex = 7 + i;
      const row = sheet.getRow(rowIndex);
      
      columns.forEach((col: any, colIdx: number) => {
        const cell = row.getCell(colIdx + 1);
        let val: any = '';
        let isFormulaCell = false;
        let generatedExcelFormula: string | null = null;
        
        if (col.id === 'id') val = req.id;
        else if (col.id === 'title') val = req.title || '';
        else if (col.id === 'priority') {
          // 5) 우선순위 높음, 중간, 낮음
          const rawP = String(req.priority || '').trim().toUpperCase();
          if (rawP === 'HIGH') val = '높음';
          else if (rawP === 'MEDIUM') val = '중간';
          else if (rawP === 'LOW') val = '낮음';
          else val = req.priority || '';
        }
        else if (col.id === 'assignees') val = (req.assignees || []).map((a: any) => a.name).join(', ');
        else if (col.id === 'dueDate') val = req.dueDate || '';
        else if (col.id === 'status') {
          // 3) 상태 대기중, 진행중, 완료
          const rawS = String(req.status || '').trim().toUpperCase();
          if (rawS === 'TODO') val = '대기중';
          else if (rawS === 'IN_PROGRESS') val = '진행중';
          else if (rawS === 'DONE') val = '완료';
          else val = req.status || '';
        }
        else if (col.type === 'button') val = col.buttonLabel;
        else if (col.type === 'checkbox') {
          const rawVal = col.isCustom ? req.customColumns?.[col.id] : req[col.id];
          val = (rawVal === 'O' || rawVal === 'o' || rawVal === 'true' || rawVal === true) ? 'O' : '';
        }
        else if (col.type === 'currency_usd') {
             const amountCol = columns.find((c: any) => c.label && c.label.includes('금액'));
             const currencyCol = columns.find((c: any) => c.label && c.label.includes('화폐'));
             if (amountCol && currencyCol) {
               const amount = Number(req.customColumns?.[amountCol.id] || 0);
               const curr = (req.customColumns?.[currencyCol.id] || '').toUpperCase();
               let krwValue = amount;
               if (curr.includes('WON') || curr.includes('KRW')) {
                 krwValue = amount * exchangeRates.KRW;
               } else if (curr.includes('EUR')) {
                 krwValue = amount * exchangeRates.EUR;
               } else if (curr.includes('US')) {
                 krwValue = amount * exchangeRates.USD;
               }
               val = krwValue / exchangeRates.USD;
             } else {
               val = 'N/A';
             }
        }
        else if (col.type === 'formula') {
           // 9) 수식 변환
           try {
             const today = new Date().toISOString().split('T')[0];
             let parsed = col.formula || '""';
             columns.forEach((c: any) => {
               const safeLabel = c.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
               const re = new RegExp(`\\[${safeLabel}\\]`, 'g');
               if (['title', 'dueDate', 'createdAt', 'status', 'priority'].includes(c.id)) {
                 parsed = parsed.replace(re, `(req.${c.id} || '')`);
               } else {
                 parsed = parsed.replace(re, `(isNaN(Number(req.customColumns?.['${c.id}'])) ? (req.customColumns?.['${c.id}'] || '') : Number(req.customColumns?.['${c.id}']))`);
               }
             });
             const SUM = (...args: any[]) => args.reduce((a, b: any) => a + (Number(b) || 0), 0);
             const AVERAGE = (...args: any[]) => args.length ? SUM(...args) / args.length : 0;
             const IF = (condition: boolean, trueVal: any, falseVal: any) => condition ? trueVal : falseVal;
             const func = new Function('req', 'today', 'SUM', 'AVERAGE', 'IF', 'KRW', 'USD', 'EUR', `try { return ${parsed}; } catch(e) { return "Error"; }`);
             val = func(req, today, SUM, AVERAGE, IF, exchangeRates.KRW, exchangeRates.USD, exchangeRates.EUR);

             if (col.formula) {
               generatedExcelFormula = convertAppFormulaToExcel(col.formula, columns, rowIndex, sheet);
               if (generatedExcelFormula) isFormulaCell = true;
             }
           } catch (e) {
             val = 'Error';
           }
        }
        else if (col.type === 'relation') {
           val = req.customColumns?.[col.id] || '';
        }
        else if (col.type === 'rollup') {
           const relColVal = req.customColumns?.[col.rollupRelId || ''] || '';
           const relIds = relColVal.split(',').map((s: string) => s.trim()).filter(Boolean);
           const linkedReqs = relIds.map((rid: string) => requirements.find((r: any) => r.id === rid)).filter(Boolean);
           if (linkedReqs.length > 0) {
             if (col.rollupAggType === 'count') {
               val = linkedReqs.length;
             } else if (col.rollupAggType === 'percent_done') {
               const doneCount = linkedReqs.filter((r: any) => r.status === 'DONE' || r.status === '완료').length;
               val = `${Math.round((doneCount / linkedReqs.length) * 100)}%`;
             }
           } else {
             val = '-';
           }
        }
        else if (col.type === 'status') {
           const rawS = String(req.customColumns?.[col.id] || '').trim().toUpperCase();
           if (rawS === 'TODO') val = '대기중';
           else if (rawS === 'IN_PROGRESS') val = '진행중';
           else if (rawS === 'DONE') val = '완료';
           else val = req.customColumns?.[col.id] || '';
        }
        else if (col.isCustom) val = req.customColumns?.[col.id] || '';

        // 4) 체크 박스 [X] -> [O]
        if (typeof val === 'string') {
          val = val.replace(/\[[xX]\]/g, '[O]');
        }

        // 1) 폰트 크기 11pt (Pretendard), LV.1 행은 굵게(bold) 표시
        const isLv1Row = ((req.indent?.title || 0) + 1) === 1;
        cell.font = { name: 'Pretendard', size: 11, bold: isLv1Row };

        // 8) 화폐 속성 검사
        const isCurrencyCol =
          col.type === 'currency_usd' ||
          (col.type as string) === 'currency' ||
          Boolean(col.showCurrency) ||
          Boolean(col.currencyUnit && col.currencyUnit !== 'NONE') ||
          Boolean(col.currency) ||
          Boolean(
            (col.id && col.id.startsWith('amount_')) ||
            col.id === 'quote_amount' ||
            col.id === 'converted_amount' ||
            col.id === 'base_price' ||
            col.id === 'quote_price'
          );
        const hasCurrencySymbol =
          typeof val === 'string' &&
          (/^[\s]*[\$₩€]/.test(val) || /원[\s]*$/.test(val));

        const cleanNumStr = String(val ?? '')
          .replace(/[\$₩€원\s,]/g, '')
          .trim();
        const isNumberLike =
          cleanNumStr !== '' &&
          !isNaN(Number(cleanNumStr)) &&
          isFinite(Number(cleanNumStr)) &&
          !/^\d{4}-\d{2}-\d{2}/.test(cleanNumStr) &&
          !(cleanNumStr.length > 1 && cleanNumStr.startsWith('0') && !cleanNumStr.startsWith('0.'));

        if ((isCurrencyCol || hasCurrencySymbol) && isNumberLike) {
          const numVal = Number(cleanNumStr);
          if (isFormulaCell && generatedExcelFormula) {
            cell.value = { formula: generatedExcelFormula, result: numVal };
          } else {
            cell.value = numVal;
          }

          const isUsd = col.type === 'currency_usd' || col.currencyUnit === 'USD' || col.currencyUnit === '$' || String(val).includes('$');
          const isEur = col.currencyUnit === 'EUR' || col.currencyUnit === '€' || String(val).includes('€');
          const isWon = col.currencyUnit === '원' || col.currencyUnit === '원화' || String(val).includes('원');

          const dp = col.decimalPlaces !== undefined ? col.decimalPlaces : (isUsd || isEur ? 2 : 0);
          if (isUsd) {
            cell.numFmt = dp > 0 ? `"$"#,##0.${"0".repeat(dp)}` : `"$"#,##0`;
          } else if (isEur) {
            cell.numFmt = `"€"#,##0.00`;
          } else if (isWon) {
            cell.numFmt = `#,##0"원"`;
          } else {
            cell.numFmt = `"₩"#,##0`;
          }

          cell.alignment = { wrapText: true, vertical: 'top', horizontal: 'right' };
        } else if ((col.type === 'number' || isNumberLike) && col.id !== 'id') {
          // 7) 숫자 속성 검사
          const numVal = Number(cleanNumStr);
          if (isFormulaCell && generatedExcelFormula) {
            cell.value = { formula: generatedExcelFormula, result: numVal };
          } else {
            cell.value = numVal;
          }

          if (col.decimalPlaces !== undefined) {
            cell.numFmt = col.decimalPlaces > 0 ? `#,##0.${"0".repeat(col.decimalPlaces)}` : `#,##0`;
          } else if (numVal % 1 !== 0) {
            cell.numFmt = `#,##0.##`;
          } else {
            cell.numFmt = `#,##0`;
          }

          cell.alignment = { wrapText: true, vertical: 'top', horizontal: 'right' };
        } else {
          // 텍스트 속성
          if (isFormulaCell && generatedExcelFormula) {
            cell.value = { formula: generatedExcelFormula, result: String(val ?? '') };
          } else {
            cell.value = String(val ?? '');
          }

          let hAlign: 'left' | 'center' | 'right' = col.alignment || 'left';
          if (['id', 'status', 'priority', 'dueDate', 'createdAt', 'checkbox'].includes(col.id) || col.type === 'checkbox') {
            hAlign = 'center';
          }
          // 2) 본문의 열에서 텍스트는 위정렬 (vertical: 'top')
          cell.alignment = { wrapText: true, vertical: 'top', horizontal: hAlign };
        }

        // 2) 텍스트 내용만큼 행 높이 최적화
        const colWidth = sheet.getColumn(colIdx + 1).width || 20;
        const displayStr = String(
          typeof cell.value === 'object' && cell.value !== null && 'result' in cell.value
            ? (cell.value as any).result
            : cell.value ?? ''
        );
        const rawLines = displayStr.split(/\r?\n/);
        let totalLinesInCell = 0;
        rawLines.forEach((line) => {
          let charUnits = 0;
          for (let c = 0; c < line.length; c++) {
            charUnits += line.charCodeAt(c) > 127 ? 1.75 : 1;
          }
          const usableChars = Math.max(8, colWidth - 2);
          totalLinesInCell += Math.max(1, Math.ceil(charUnits / usableChars));
        });
        const neededHeight = Math.min(350, Math.max(22, totalLinesInCell * 17 + 5));
        if ((row.height || 22) < neededHeight) {
          row.height = neededHeight;
        }

        // Background
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
        
        // 10) 열 테두리 색상 반영
        const colBorderColorArgb =
          col.borderColor && col.borderColor !== 'transparent'
            ? hexToArgb(col.borderColor)
            : null;

        cell.border = {
          top: isLv1Row
            ? { style: 'medium', color: { argb: 'FF000000' } }
            : { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: isLv1Row
            ? { style: 'medium', color: { argb: 'FF000000' } }
            : { style: 'thin', color: { argb: 'FFCBD5E1' } },
          left: {
            style: colBorderColorArgb ? 'medium' : 'thin',
            color: { argb: colBorderColorArgb || 'FFCBD5E1' },
          },
          right: {
            style: colBorderColorArgb
              ? 'medium'
              : colIdx === columns.length - 1
                ? 'thin'
                : undefined,
            color: {
              argb:
                colBorderColorArgb ||
                (colIdx === columns.length - 1 ? 'FFCBD5E1' : undefined),
            },
          },
        };
      });
    });

    const exportPath = config.excelExportPath;
    
    if (exportPath) {
      // Save directly to path
      const targetDir = path.resolve(exportPath);
      if (!fs.existsSync(targetDir)) {
         fs.mkdirSync(targetDir, { recursive: true });
      }
      const filename = `Requirements_${new Date().toISOString().split('T')[0]}.xlsx`;
      const fullPath = path.join(targetDir, filename);
      await workbook.xlsx.writeFile(fullPath);
      return res.json({ success: true, savedPath: fullPath });
    } else {
      // Return as buffer for browser download
      const buffer = await workbook.xlsx.writeBuffer();
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="Requirements_Export.xlsx"');
      return res.send(Buffer.from(buffer));
    }
  } catch (error) {
    console.error('Excel Export Error:', error);
    res.status(500).json({ error: String(error) });
  }
};
