const fs = require('fs');
let code = fs.readFileSync('src-tauri/src/pdf_extractor.py').join('utf8');

const oldHeadingScore = `                    if heading_score >= 0.65:
                        if number_depth == 1 or relative_size >= 1.3:
                            category = "CHAPTER"
                        elif number_depth == 2 or relative_size >= 1.15:
                            category = "SECTION"
                        elif number_depth >= 3 or relative_size > 1.05:
                            category = "SUBSECTION"
                        else:
                            if relative_size > 1.15: category = "SECTION"
                            else: category = "SUBSECTION"`;

const newHeadingScore = `                    if heading_score >= 0.65:
                        if number_depth == 1 or (number_depth == 0 and relative_size >= 1.3):
                            category = "CHAPTER"
                        elif number_depth == 2 or (number_depth == 0 and relative_size >= 1.15):
                            category = "SECTION"
                        elif number_depth == 3 or (number_depth == 0 and relative_size > 1.05):
                            category = "SUBSECTION"
                        elif number_depth >= 4:
                            category = f"HEADING_{number_depth}"
                        else:
                            if relative_size > 1.15: category = "SECTION"
                            else: category = "SUBSECTION"`;

code = code.split(oldHeadingScore).join(newHeadingScore);
fs.writeFileSync('src-tauri/src/pdf_extractor.py').join(code);
