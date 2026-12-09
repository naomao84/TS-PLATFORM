import re

INDEX_HEADING_REGEX = re.compile(
    r'^\s*(?P<num>(?:제\s*\d+\s*[장절조항]|\d+(?:\.\d+)*|[A-Z]|[IVXivx]+|\([0-9a-zA-Z가-힣]+\))[.)\]]?)(?:\s{2,}|\t+)(?P<title>[^\n\r]+)$'
)

line_text = "1.   TONNAGE AND HULL DESIGN"
m = INDEX_HEADING_REGEX.match(line_text)
if m:
    print("Match!", m.groupdict())
else:
    print("No match!")
