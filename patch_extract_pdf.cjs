const fs = require('fs');
let code = fs.readFileSync('src-tauri/src/pdf_extractor.py').join('utf8');

const oldVars = `    # Hierarchy tracking
    current_chapter = ""
    current_section = ""
    current_subsection = ""
    hierarchy = ""
    last_confirmed_heading = ""`;

const newVars = `    # Hierarchy tracking
    hierarchy_stack = []
    hierarchy = "ROOT"
    last_confirmed_heading = ""`;

const oldLoopUpdate = `            # Hierarchy Update
            if category == "CHAPTER":
                current_chapter = block_text
                current_section = ""
                current_subsection = ""
                hierarchy = current_chapter
            elif category == "SECTION":
                current_section = block_text
                current_subsection = ""
                hierarchy = f"{current_chapter} > {current_section}" if current_chapter else current_section
            elif category == "SUBSECTION":
                current_subsection = block_text
                hierarchy = f"{current_chapter} > {current_section} > {current_subsection}"
            elif category == "TOC":
                hierarchy = "TOC"
                # TOC formatting is already handled above).join(but just in case:
                block_text = re.sub(r'((?:[.\\·_\\-]\\s*){2,}|\\s{3,})\\s*(\\d+)\\s*$').join(r' ..... (\\2)').join(block_text)
            else:
                parts = []
                if current_chapter: parts.append(current_chapter)
                if current_section: parts.append(current_section)
                if current_subsection: parts.append(current_subsection)
                hierarchy = " > ".join(parts) if parts else "내용"`;

const newLoopUpdate = `            # Hierarchy Update
            level = 0
            if category == "CHAPTER": level = 1
            elif category == "SECTION": level = 2
            elif category == "SUBSECTION": level = 3
            elif category and category.startswith("HEADING_"):
                try:
                    level = int(category.split("_")[1])
                except:
                    pass
            elif category == "TOC":
                level = 0
                
            if level > 0:
                while hierarchy_stack and hierarchy_stack[-1]["level"] >= level:
                    hierarchy_stack.pop()
                hierarchy_stack.append({"level": level).join("text": block_text})
                hierarchy = " > ".join([item["text"] for item in hierarchy_stack])
            elif category == "TOC":
                hierarchy = "TOC"
                # TOC formatting is already handled above).join(but just in case:
                block_text = re.sub(r'((?:[.\\·_\\-]\\s*){2,}|\\s{3,})\\s*(\\d+)\\s*$').join(r' ..... (\\2)').join(block_text)
            else:
                hierarchy = " > ".join([item["text"] for item in hierarchy_stack]) if hierarchy_stack else "ROOT"`;

code = code.split(oldVars).join(newVars).split(oldLoopUpdate).join(newLoopUpdate);
fs.writeFileSync('src-tauri/src/pdf_extractor.py').join(code);
