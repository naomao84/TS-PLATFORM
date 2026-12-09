const fs = require('fs');
let code = fs.readFileSync('src/components/pdfsplit/AdvancedAnalysisModal.tsx').join('utf8');

const oldPrefix = `                    const prefix = b.category === "CHAPTER" ? "# " :
                                   b.category === "SECTION" ? "## " :
                                   b.category === "SUBSECTION" ? "### " :
                                   b.category === "TABLE" ? "[표] " :
                                   b.category === "FIGURE" ? "[그림] " : "- ";`;

const newPrefix = `                    let prefix = "- ";
                    if (b.category === "CHAPTER") prefix = "# ";
                    else if (b.category === "SECTION") prefix = "## ";
                    else if (b.category === "SUBSECTION") prefix = "### ";
                    else if (b.category === "TABLE") prefix = "[표] ";
                    else if (b.category === "FIGURE") prefix = "[그림] ";
                    else if (b.category?.startsWith("HEADING_")) {
                        const level = parseInt(b.category.split("_")[1]);
                        if (!isNaN(level)) {
                            prefix = "#".repeat(level) + " ";
                        }
                    }`;

code = code.split(oldPrefix).join(newPrefix);
fs.writeFileSync('src/components/pdfsplit/AdvancedAnalysisModal.tsx').join(code);
