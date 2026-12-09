import sys

def patch(filename, old, new):
    with open(filename, 'r', encoding='utf8') as f:
        content = f.read()
    if old not in content:
        print(f"Warning: Could not find target block in {filename}")
    content = content.replace(old, new)
    with open(filename, 'w', encoding='utf8') as f:
        f.write(content)

oldClassify = r"""        system = (
            "You are a document structure classifier for Korean technical PDFs. "
            "Given block metadata, classify into CHAPTER, SECTION, SUBSECTION, BODY, "
            "TABLE_CAPTION, or FIGURE_CAPTION. "
            'Return ONLY a JSON object with "category" (string) and "confidence" (number between 0 and 1). '
            'Do not include any other text or markdown formatting. Example: {"category": "BODY", "confidence": 0.85}'
        )"""
newClassify = r"""        system = (
            "You are a document structure classifier for Korean technical PDFs. "
            "Given block metadata, classify into CHAPTER, SECTION, SUBSECTION, BODY, "
            "TABLE_CAPTION, or FIGURE_CAPTION. "
            'Return ONLY a JSON object with "category" (string), "confidence" (number between 0 and 1), and "reason" (string explaining why). '
            'Do not include any other text or markdown formatting. Example: {"category": "BODY", "confidence": 0.85, "reason": "이전 문맥과 이어지는 일반 문장입니다."}'
        )"""
patch('src-tauri/src/pdf_extractor.py', oldClassify.lstrip('\n'), newClassify.lstrip('\n'))

with open('src-tauri/src/pdf_extractor.py', 'r', encoding='utf8') as f:
    content = f.read()

# Replace the output rules in Refine system prompt
oldRule = '4. [출력 제한]: [이전/이후 문맥]은 상황 파악용입니다. 오직 교정된 [복원 대상] 텍스트만 출력하며, "결과는 다음과 같습니다" 등의 인사말이나 부연 설명을 절대 포함하지 마십시오.'
newRule = '4. [출력 제한]: 반드시 JSON 형식으로만 응답해야 합니다. "text" 필드에는 교정된 텍스트를, "reason" 필드에는 복원 사유를 간략히 적어주세요. 마크다운(` ``` `)을 포함하지 마십시오.'
if oldRule in content:
    content = content.replace(oldRule, newRule)
else:
    print("Could not find oldRule")

oldEx = '-> [출력]: 새로운 패러다임이 등장하였으며,'
newEx = '-> [출력]: {"text": "새로운 패러다임이 등장하였으며,", "reason": "불필요한 줄바꿈과 공백 제거"}'
if oldEx in content: content = content.replace(oldEx, newEx)

oldEx2 = '-> [출력]: 구분 매출액(억원) 영업이익 1분기 150 20'
newEx2 = '-> [출력]: {"text": "구분 매출액(억원) 영업이익 1분기 150 20", "reason": "표 데이터이므로 원문 보존"}'
if oldEx2 in content: content = content.replace(oldEx2, newEx2)

with open('src-tauri/src/pdf_extractor.py', 'w', encoding='utf8') as f:
    f.write(content)
