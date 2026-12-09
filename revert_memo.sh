#!/bin/bash
sed -i 's/{col.label}{col.description \&\& <MessageSquareText className="inline-block w-3 h-3 ml-1 text-brand-primary" \/>}/{col.label}/g' src/components/Spreadsheet.tsx
