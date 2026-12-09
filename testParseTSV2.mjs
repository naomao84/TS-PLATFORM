const parseTSV = (str) => {
  const rows = [];
  let currentRow = [];
  let currentCell = "";
  let inQuotes = false;
  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    const nextChar = str[i + 1];
    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentCell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "\t" && !inQuotes) {
      currentRow.push({ text: currentCell });
      currentCell = "";
    } else if (char === "\r" && nextChar === "\n" && !inQuotes) {
      currentRow.push({ text: currentCell });
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
      i++;
    } else if (char === "\n" && !inQuotes) {
      currentRow.push({ text: currentCell });
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += char;
    }
  }
  if (currentCell !== "" || currentRow.length > 0) {
    currentRow.push({ text: currentCell });
    if (currentRow.length !== 1 || currentRow[0].text !== "") {
      rows.push(currentRow);
    }
  }
  return rows;
};

const str1 = '"This is a ""test"" of quotes"';
console.log(JSON.stringify(parseTSV(str1)));
const str2 = '"A cell with\na newline"';
console.log(JSON.stringify(parseTSV(str2)));
const str3 = 'Unquoted text with "quotes" inside';
console.log(JSON.stringify(parseTSV(str3)));
