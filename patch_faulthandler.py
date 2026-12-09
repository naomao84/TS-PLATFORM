import sys

with open("src-tauri/src/pdf_extractor.py", "r") as f:
    code = f.read()

import_statement = """import sys
import json
import os
import re
import math
import traceback
import faulthandler

faulthandler.enable()
"""

code = code.replace("import sys\nimport json\nimport os\nimport re\nimport math\nimport traceback", import_statement)

with open("src-tauri/src/pdf_extractor.py", "w") as f:
    f.write(code)
