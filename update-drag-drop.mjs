import fs from "fs";
const file = "src/components/Spreadsheet.tsx";
let code = fs.readFileSync(file, "utf8");

const replacement = `  const handleRowDrop = useCallback(
    (e: React.DragEvent, targetRowId: string) => {
      e.preventDefault();
      setDragOverRowId(null);
      if (!draggedRowId) return;

      if (e.altKey) {
        handleDuplicateRow(draggedRowId, targetRowId);
      } else {
        if (draggedRowId === targetRowId) {
          setDraggedRowId(null);
          return;
        }

        setRequirements((prev) => {
          const draft = [...prev];
          const fromIndex = draft.findIndex((r) => r.id === draggedRowId);
          const toIndex = draft.findIndex((r) => r.id === targetRowId);
          if (fromIndex === -1 || toIndex === -1) return prev;

          const [removed] = draft.splice(fromIndex, 1);
          draft.splice(toIndex, 0, removed);
          return draft;
        });
      }
      setDraggedRowId(null);
    },
    [draggedRowId, handleDuplicateRow, setRequirements],
  );`;

const newCode = `  const handleRowDrop = useCallback(
    (e: React.DragEvent, targetRowId: string) => {
      e.preventDefault();
      setDragOverRowId(null);
      if (!draggedRowId) return;

      const isBulkDrag = selectedIds.includes(draggedRowId) && selectedIds.length > 1;
      const rowsToProcess = isBulkDrag ? selectedIds : [draggedRowId];

      if (e.altKey) {
        // Bulk duplicate
        setRequirements((prev) => {
          const draft = [...prev];
          let currentIndexToInsert = draft.findIndex((r) => r.id === targetRowId);
          if (currentIndexToInsert === -1) return prev;
          
          rowsToProcess.forEach((id) => {
            const sourceRow = draft.find((r) => r.id === id);
            if (!sourceRow) return;
            
            // Generate new ID logic similar to handleDuplicateRow
            const prefixMatch = sourceRow.id.match(/^([a-zA-Z]+-?)/);
            const prefix = prefixMatch ? prefixMatch[1] : "REQ-";
            const maxNumericId = draft.reduce((max, r) => {
              const match = r.id.match(new RegExp(\`^\${prefix}(\\\\d+)\`));
              return match ? Math.max(max, parseInt(match[1], 10)) : max;
            }, 0);
            const nextId = \`\${prefix}\${String(maxNumericId + 1).padStart(3, "0")}\`;
            
            const clone = {
              ...sourceRow,
              id: nextId,
              title: \`\${sourceRow.title} (복사본)\`,
              assignees: [...sourceRow.assignees],
              customColumns: { ...sourceRow.customColumns },
            };
            
            draft.splice(currentIndexToInsert + 1, 0, clone);
            currentIndexToInsert++; // Insert next clone after this one
          });
          return draft;
        });
      } else {
        if (rowsToProcess.includes(targetRowId)) {
          setDraggedRowId(null);
          return; // Drop onto itself or selection
        }

        setRequirements((prev) => {
          const draft = [...prev];
          
          // Elements to move
          const itemsToInsert = draft.filter(r => rowsToProcess.includes(r.id));
          
          // Remaining elements
          const remaining = draft.filter(r => !rowsToProcess.includes(r.id));
          
          let toIndex = remaining.findIndex((r) => r.id === targetRowId);
          if (toIndex === -1) return prev;

          // Insert items
          remaining.splice(toIndex, 0, ...itemsToInsert);

          return remaining;
        });
      }
      setDraggedRowId(null);
    },
    [draggedRowId, selectedIds, setRequirements],
  );`;

code = code.replace(replacement, newCode);
fs.writeFileSync(file, code);
