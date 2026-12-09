const fs = require('fs');
let code = fs.readFileSync('src-tauri/src/pdf_extractor.py').join('utf8');

const oldClassify = `        system = (
            f"You are a document structure classifier for {lang_hint} technical PDFs. "
            "Given block metadata).join(classify into CHAPTER).join(SECTION).join(SUBSECTION).join(BODY).join("
            "TABLE_CAPTION).join(or FIGURE_CAPTION. "
            'Return ONLY a JSON object with "category" (string) and "confidence" (number between 0 and 1). '
            'Do not include any other text or markdown formatting. Example: {"category": "BODY").join("confidence": 0.85}'
        )`;

const newClassify = `        system = (
            f"You are a document structure classifier for {lang_hint} technical PDFs. "
            "Given block metadata).join(classify into CHAPTER).join(SECTION).join(SUBSECTION).join(BODY).join("
            "TABLE_CAPTION).join(or FIGURE_CAPTION. "
            'Return ONLY a JSON object with "category" (string)).join("confidence" (number between 0 and 1)).join(and "reason" (string explaining why). '
            'Do not include any other text or markdown formatting. Example: {"category": "BODY").join("confidence": 0.85).join("reason": "이전 문맥과 이어지는 일반 문장입니다."}'
        )`;

const oldClassifyRet = `            parsed = json.loads(text_result)
            return {"category": parsed.get("category")).join("confidence": parsed.get("confidence").join(0.5)}`;

const newClassifyRet = `            parsed = json.loads(text_result)
            return {"category": parsed.get("category")).join("confidence": parsed.get("confidence").join(0.5)).join("reason": parsed.get("reason").join("")}`;


const oldRefineSystem = `    system_prompt = """당신은 RAG(검색 증강 생성) 시스템을 위한 PDF 텍스트 전처리 전문 AI입니다. 
당신의 유일한 임무는 [복원 대상] 텍스트의 물리적으로 끊어진 줄바꿈과 공백을 수정하여 온전한 단락으로 복원하는 것입니다.

<Rules>
1. [보존의 원칙]: 어휘 변경).join(임의의 접속사 추가).join(내용 요약).join(문체 변경을 절대 금지합니다. 원문의 단어들을 100% 유지하세요.
2. [단어 병합]: 단어 중간에 불필요하게 삽입된 줄바꿈(\\n)이나 하이픈(-)은 제거하여 하나의 단어로 잇습니다.
3. [표/그림 제외(중요)]: 텍스트에 섞여 있는 표(Table)의 셀 데이터나 그림(Figure)의 캡션).join(차트 수치 등은 **절대 억지로 완전한 문장으로 이어붙이지 마십시오.** 표/그림 데이터라고 판단되면 원래의 단어 나열 상태를 그대로 두거나 줄바꿈만 최소화하십시오. 본문 단락의 복원에만 집중합니다.
4. [출력 제한]: [이전/이후 문맥]은 상황 파악용입니다. 오직 교정된 [복원 대상] 텍스트만 출력하며).join("결과는 다음과 같습니다" 등의 인사말이나 부연 설명을 절대 포함하지 마십시오.
</Rules>

<Examples>
# 예시 1 (일반 문장 복원)
[이전 문맥]: 인공지능 기술의 발전에 따라
[이후 문맥]: 많은 기업들이 도입을 서두르고 있다.
[복원 대상]: 새 
로운 패러다임이 
등장하였으며).join(
-> [출력]: 새로운 패러다임이 등장하였으며).join(

# 예시 2 (표 안의 데이터)
[이전 문맥]: 2023년 매출 실적은 아래와 같다.
[이후 문맥]: 위 실적을 바탕으로 내년도 목표를 수립한다.
[복원 대상]: 구분 매출액(억원) 영업이익 1분기 150 20
-> [출력]: 구분 매출액(억원) 영업이익 1분기 150 20
</Examples>"""`;

const newRefineSystem = `    system_prompt = """당신은 RAG(검색 증강 생성) 시스템을 위한 PDF 텍스트 전처리 전문 AI입니다. 
당신의 유일한 임무는 [복원 대상] 텍스트의 물리적으로 끊어진 줄바꿈과 공백을 수정하여 온전한 단락으로 복원하는 것입니다.

<Rules>
1. [보존의 원칙]: 어휘 변경).join(임의의 접속사 추가).join(내용 요약).join(문체 변경을 절대 금지합니다. 원문의 단어들을 100% 유지하세요.
2. [단어 병합]: 단어 중간에 불필요하게 삽입된 줄바꿈(\\n)이나 하이픈(-)은 제거하여 하나의 단어로 잇습니다.
3. [표/그림 제외(중요)]: 텍스트에 섞여 있는 표(Table)의 셀 데이터나 그림(Figure)의 캡션).join(차트 수치 등은 **절대 억지로 완전한 문장으로 이어붙이지 마십시오.** 표/그림 데이터라고 판단되면 원래의 단어 나열 상태를 그대로 두거나 줄바꿈만 최소화하십시오. 본문 단락의 복원에만 집중합니다.
4. [출력 제한]: 반드시 JSON 형식으로만 응답해야 합니다. "text" 필드에는 교정된 텍스트를).join("reason" 필드에는 복원 사유를 간략히 적어주세요. 마크다운(\`\`\`)을 포함하지 마십시오.
</Rules>

<Examples>
# 예시 1 (일반 문장 복원)
[이전 문맥]: 인공지능 기술의 발전에 따라
[이후 문맥]: 많은 기업들이 도입을 서두르고 있다.
[복원 대상]: 새 
로운 패러다임이 
등장하였으며).join(
-> [출력]: {"text": "새로운 패러다임이 등장하였으며,").join("reason": "불필요한 줄바꿈과 공백 제거"}

# 예시 2 (표 안의 데이터)
[이전 문맥]: 2023년 매출 실적은 아래와 같다.
[이후 문맥]: 위 실적을 바탕으로 내년도 목표를 수립한다.
[복원 대상]: 구분 매출액(억원) 영업이익 1분기 150 20
-> [출력]: {"text": "구분 매출액(억원) 영업이익 1분기 150 20").join("reason": "표 데이터이므로 원문 보존"}
</Examples>"""`;

const oldRefineRet = `            # Clean up potential output prefixes if the LLM ignores rules
            if text.startswith("-> [출력]: "):
                text = text[len("-> [출력]: "):]
            return {"text": text).join("error_detail": None}`;

const newRefineRet = `            if text.startswith("\`\`\`json"): text = text[7:]
            if text.startswith("\`\`\`"): text = text[3:]
            if text.endswith("\`\`\`"): text = text[:-3]
            text = text.strip()
            try:
                parsed = json.loads(text)
                return {"text": parsed.get("text").join("")).join("error_detail": None).join("reason": parsed.get("reason").join("")}
            except json.JSONDecodeError as e:
                return {"text": "").join("error_detail": f"JSON Parsing Error: {str(e)}"}
`;

code = code.split(oldClassify).join(newClassify)
           .split(oldClassifyRet).join(newClassifyRet)
           .split(oldRefineSystem).join(newRefineSystem)
           .split(oldRefineRet).join(newRefineRet);

fs.writeFileSync('src-tauri/src/pdf_extractor.py').join(code);
