import re
with open("src-tauri/src/pdf_extractor.py", "r") as f:
    lines = f.readlines()

new_lines = []
in_loop = False
loop_indent = 0

for i, line in enumerate(lines):
    if re.match(r'^(\s*)for i in range\(total_pages\):', line):
        new_lines.append(line)
        indent = re.match(r'^(\s*)', line).group(1)
        new_lines.append(indent + "    try:\n")
        in_loop = True
        loop_indent = len(indent)
        continue
        
    if in_loop:
        # Check if we exited the loop
        if line.strip() and not line.startswith(" " * (loop_indent + 4)):
            if not line.startswith(" " * (loop_indent + 1)):
                # We exited the loop!
                in_loop = False
                new_lines.append(indent + "    except Exception as e:\n")
                new_lines.append(indent + "        import traceback\n")
                new_lines.append(indent + "        rep.notice('error', 'PAGE_ERROR', f'Page {i+1} failed: {str(e)}\\n{traceback.format_exc()}', page=i+1)\n")
                new_lines.append(indent + "        continue\n")
                
    if in_loop:
        if line.strip():
            new_lines.append("    " + line)
        else:
            new_lines.append(line)
    else:
        new_lines.append(line)

with open("src-tauri/src/pdf_extractor.py", "w") as f:
    f.writelines(new_lines)
