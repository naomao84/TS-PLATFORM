import os
import sys

def patch(filename, old, new):
    with open(filename, 'r', encoding='utf8') as f:
        content = f.read()
    if old not in content:
        print(f"Warning: Could not find target block in {filename} (maybe already patched?)")
    content = content.replace(old, new)
    with open(filename, 'w', encoding='utf8') as f:
        f.write(content)

# patch 1: patch_extract_pdf
old_vars = """    # Hierarchy tracking
    current_chapter = ""
    current_section = ""
    current_subsection = ""
    hierarchy = ""
    last_confirmed_heading = ""\"\"\"
new_vars = """    # Hierarchy tracking
    hierarchy_stack = []
    hierarchy = "ROOT"
    last_confirmed_heading = ""\"\"\"
patch('src-tauri/src/pdf_extractor.py', old_vars, new_vars)

old_loop = """            # Hierarchy Update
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
                # TOC formatting is already handled above, but just in case:
                block_text = re.sub(r'((?:[.\·_\-]\s*){2,}|\s{3,})\s*(\d+)\s*$', r' ..... (\2)', block_text)
            else:
                parts = []
                if current_chapter: parts.append(current_chapter)
                if current_section: parts.append(current_section)
                if current_subsection: parts.append(current_subsection)
                hierarchy = " > ".join(parts) if parts else "내용"\"\"\"
new_loop = """            # Hierarchy Update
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
                hierarchy_stack.append({"level": level, "text": block_text})
                hierarchy = " > ".join([item["text"] for item in hierarchy_stack])
            elif category == "TOC":
                hierarchy = "TOC"
                # TOC formatting is already handled above, but just in case:
                block_text = re.sub(r'((?:[.\·_\-]\s*){2,}|\s{3,})\s*(\d+)\s*$', r' ..... (\2)', block_text)
            else:
                hierarchy = " > ".join([item["text"] for item in hierarchy_stack]) if hierarchy_stack else "ROOT"\"\"\"
patch('src-tauri/src/pdf_extractor.py', old_loop, new_loop)

# patch 2: heading depth
old_heading = """                    if heading_score >= 0.65:
                        if number_depth == 1 or relative_size >= 1.3:
                            category = "CHAPTER"
                        elif number_depth == 2 or relative_size >= 1.15:
                            category = "SECTION"
                        elif number_depth >= 3 or relative_size > 1.05:
                            category = "SUBSECTION"
                        else:
                            if relative_size > 1.15: category = "SECTION"
                            else: category = "SUBSECTION"\"\"\"
new_heading = """                    if heading_score >= 0.65:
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
                            else: category = "SUBSECTION"\"\"\"
patch('src-tauri/src/pdf_extractor.py', old_heading, new_heading)

# patch 3: ui heading prefix
old_ui_prefix = """                    const prefix = b.category === "CHAPTER" ? "# " :
                                   b.category === "SECTION" ? "## " :
                                   b.category === "SUBSECTION" ? "### " :
                                   b.category === "TABLE" ? "[표] " :
                                   b.category === "FIGURE" ? "[그림] " : "- ";\"\"\"
new_ui_prefix = """                    let prefix = "- ";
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
                    }\"\"\"
patch('src/components/pdfsplit/AdvancedAnalysisModal.tsx', old_ui_prefix, new_ui_prefix)

