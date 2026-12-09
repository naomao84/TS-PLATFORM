const rows = [
  [{text: "Item 1"}],
  [{text: ""}, {text: "Item 1.1"}],
  [{text: ""}, {text: ""}, {text: "Item 1.1.1"}]
];

const isIndentedList = rows.every(row => {
  const nonEmptyCount = row.filter(c => c.text !== "").length;
  return nonEmptyCount <= 1;
});

if (isIndentedList) {
  const condensedRows = rows.map(row => {
    const textIndex = row.findIndex(c => c.text !== "");
    if (textIndex === -1) return [{text: ""}];
    const tabs = "\t".repeat(textIndex);
    return [{text: tabs + row[textIndex].text}];
  });
  console.log("Condensed:", condensedRows);
}
