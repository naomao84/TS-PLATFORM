interface TextRun {
  start: number;
  end: number;
  bold?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  size?: number;
}

function toExcelRichText(text: string, runs: TextRun[], defaultFont?: any) {
  if (!runs || runs.length === 0) return text;
  
  // We need to slice the string based on style changes.
  // We can evaluate style for each character or just use boundaries.
  const styleAt = (idx: number) => {
    let style = { ...defaultFont };
    for (const r of runs) {
      if (idx >= r.start && idx < r.end) {
        if (r.bold !== undefined) style.bold = r.bold;
        if (r.underline !== undefined) style.underline = r.underline;
        if (r.strike !== undefined) style.strike = r.strike;
        if (r.color) style.color = { argb: "FF" + r.color.replace("#", "") };
        if (r.size) style.size = r.size;
      }
    }
    return style;
  };

  const isSameStyle = (s1: any, s2: any) => JSON.stringify(s1) === JSON.stringify(s2);

  const fragments = [];
  let currentStyle = styleAt(0);
  let currentText = text[0] || "";

  for (let i = 1; i < text.length; i++) {
    const s = styleAt(i);
    if (!isSameStyle(currentStyle, s)) {
      fragments.push({ font: currentStyle, text: currentText });
      currentStyle = s;
      currentText = text[i];
    } else {
      currentText += text[i];
    }
  }
  if (currentText) {
    fragments.push({ font: currentStyle, text: currentText });
  }

  return { richText: fragments };
}
console.log(JSON.stringify(toExcelRichText("Hello World", [{ start: 0, end: 5, bold: true, color: "FF0000" }]), null, 2));
