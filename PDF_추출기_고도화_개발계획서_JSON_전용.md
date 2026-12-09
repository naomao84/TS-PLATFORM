
# PDF 문서 추출 엔진 고도화 개발계획서
## JSON 기반 자체 앱 연동 / OCR 미적용 버전

> 본 문서는 현재 개발 중인 `pdf_extractor.py`를 기준으로, 최종 산출물을 **Excel이 아닌 JSON**으로 사용하고 **OCR PDF는 처리 대상에서 제외**한다는 조건을 반영하여 개발 방향을 재정의한 문서이다.

---

# 1. 개발 목표

현재 시스템의 최종 목적은 다음과 같다.

```text
PDF
 ↓
PyMuPDF 기반 구조/레이아웃 분석
 ↓
문서별 Layout Profile 생성
 ↓
장/절/항 후보 탐지
 ↓
Local LLM을 이용한 구조 판정
 ↓
문단/줄바꿈 복원
 ↓
표/그림 분리
 ↓
계층(Hierarchy) 구성
 ↓
검증
 ↓
Structured JSON
 ↓
자체 개발 앱에서 데이터 활용
```

이번 고도화에서는 다음 두 가지를 명확히 한다.

### 적용

- Text-based PDF
- PyMuPDF로 텍스트 layer를 정상적으로 읽을 수 있는 PDF
- 복잡한 장/절/항 구조
- PDF마다 다른 폰트 크기
- PDF마다 다른 번호 체계
- 표
- 그림
- 반복 머리말/꼬리말
- 다단 문서
- Local LLM 기반 구조 분석 및 텍스트 복원

### 미적용

- OCR PDF
- 이미지로만 구성된 PDF
- 스캔 문서에서의 문자 인식

따라서 OCR 엔진 개발 및 OCR 정확도 검증에 대한 기능은 이번 개발 범위에서 제외한다.

---

# 2. 현재 `pdf_extractor.py` 분석

현재 코드는 이미 다음 기능을 가지고 있다.

```text
PyMuPDF
 ├─ PDF 페이지 접근
 ├─ text 추출
 ├─ bbox 추출
 ├─ font size 추출
 ├─ bold 여부 추출
 ├─ 표 탐색
 ├─ 이미지 탐색
 └─ block 정렬

Rule
 ├─ 장 제목
 ├─ 절 제목
 ├─ 항 제목
 └─ 내용

Hierarchy
 ├─ chapter
 ├─ section
 └─ subsection

Local LLM
 └─ 문장/줄바꿈 복원

Output
 └─ JSON
```

현재 코드에서 이미 `get_text("dict")`를 통해 block의 bbox와 span의 font 정보를 확보하고 있으므로, 기존 구조를 완전히 버리지 않고 **문서 전체 profiling → 다중 feature 분석 → LLM 구조 판정**으로 확장하는 것이 가장 적절하다.

---

# 3. 이번 개발에서 가장 중요한 변경점

## 기존 방식

현재 장/절/항은 사실상 다음과 같은 고정 기준에 의존한다.

```python
if max_size > 14 and is_bold:
    category = "장 제목"
elif max_size > 12 and is_bold:
    category = "절 제목"
elif max_size > 10 and is_bold:
    category = "항 제목"
```

이 방식은 PDF마다 폰트 크기가 다른 경우 취약하다.

예를 들어:

### 문서 A

```text
장   16pt
절   14pt
항   12pt
본문 10pt
```

### 문서 B

```text
장   14pt
절   12pt
항   11pt
본문 10pt
```

### 문서 C

```text
장   12pt
절   12pt
항   10pt
본문 10pt
```

절대값 기준으로는 문서 C의 장과 절을 정확하게 구분하기 어렵다.

---

# 4. 핵심 개선 방향

## "폰트 크기 기반"에서 "문서 구조 기반"으로 변경

새로운 구조는 다음과 같다.

```text
PDF 전체 분석
 ↓
Font Profile
 ↓
Body Font 추정
 ↓
Heading Font Cluster 추정
 ↓
Numbering Profile
 ↓
Indent Profile
 ↓
Spacing Profile
 ↓
Header/Footer Profile
 ↓
Column Profile
 ↓
Heading Candidate Detection
 ↓
Local LLM Classification
 ↓
Hierarchy Builder
```

즉, PDF마다 먼저 **자기 자신을 기준으로 기준값을 생성**한다.

---

# 5. Document Profile

PDF를 페이지별로 바로 처리하지 않고 초기 단계에서 문서 전체의 통계정보를 만든다.

## 수집 정보

### Font

- font family
- font size
- font size별 사용 빈도
- bold 비율
- italic 비율
- font size별 block 수

### Layout

- x0
- x1
- y0
- y1
- block width
- block height
- line spacing
- block spacing
- 좌측 들여쓰기

### Structure

- 번호 패턴
- 번호 깊이
- 번호와 텍스트 사이 거리
- heading 후보 비율

---

# 6. Body Font 자동 추정

문서 전체에서 가장 많이 사용되는 font size가 항상 본문은 아니다.

따라서 다음 조건을 조합한다.

```text
사용 빈도
+
페이지 전체 분포
+
긴 텍스트 block 비율
+
문장형 텍스트 비율
+
Bold 비율
+
일반적인 paragraph 위치
```

예:

```text
9pt   → 각주
10pt  → 본문
11pt  → 항
12pt  → 절
14pt  → 장
18pt  → 문서 제목
```

최종적으로:

```json
{
  "bodyFontSize": 10.0,
  "bodyFontConfidence": 0.94
}
```

와 같이 저장한다.

---

# 7. Relative Font Size

본문 폰트를 기준으로 상대값을 계산한다.

```text
relativeFontSize =
    blockFontSize / bodyFontSize
```

예:

```text
본문 10pt

9pt  → 0.90
10pt → 1.00
11pt → 1.10
12pt → 1.20
14pt → 1.40
```

따라서 다른 PDF에서도 동일한 분석 논리를 적용할 수 있다.

---

# 8. 장/절/항 판정에 사용하는 Feature

최종적으로 하나의 block을 다음 관점에서 분석한다.

| Feature | 설명 | 중요도 |
|---|---|---:|
| Relative Font Size | 본문 대비 폰트 크기 | 매우 높음 |
| Bold Ratio | Bold 문자 비율 | 높음 |
| Number Pattern | 번호 체계 | 매우 높음 |
| Number Depth | 번호의 계층 깊이 | 매우 높음 |
| Indent | 좌측 들여쓰기 | 높음 |
| Space Before | 위쪽 여백 | 중간 |
| Space After | 아래쪽 여백 | 중간 |
| Text Length | 제목 길이 | 보조 |
| Sentence Ending | 문장 종결 여부 | 보조 |
| Position | 페이지 내 위치 | 보조 |
| Previous/Next Block | 앞뒤 구조 | 높음 |

---

# 9. 번호 체계 분석을 핵심 기능으로 추가

기술문서에서는 번호 체계가 매우 강력한 구조 정보다.

다음 패턴을 지원한다.

```text
1
2
3

1.
2.
3.

1.1
1.2
1.3

1.1.1
1.1.2

1-1
1-2

가.
나.
다.

A.
B.
C.

Ⅰ.
Ⅱ.
Ⅲ.

(1)
(2)
(3)

①
②
③
```

특히 다음과 같은 경우는 매우 강력한 근거가 된다.

```text
2. 전력계통
2.1 MVDC
2.2 AC Distribution
2.2.1 발전기
2.2.2 배전반
```

이 경우 번호 자체가 hierarchy를 거의 결정한다.

---

# 10. Number Depth

번호를 parsing하여 깊이를 계산한다.

예:

```text
2             → depth 1
2.1           → depth 2
2.1.1         → depth 3
2.1.1.1       → depth 4
```

이 정보를 hierarchy 생성에 직접 사용한다.

따라서 최종적으로는:

```text
Chapter
Section
Subsection
Paragraph
```

를 단순히 폰트로 결정하는 것이 아니라 **번호 체계 + layout + font**를 종합하여 결정한다.

---

# 11. Heading Score

각 block마다 제목 가능성을 수치화한다.

예:

```text
HeadingScore =
    FontScore
  + BoldScore
  + NumberScore
  + IndentScore
  + SpacingScore
  + ContextScore
```

실제 구현에서는 가중치를 적용한다.

예:

```text
Font          25%
Bold          15%
Number        25%
Indent        10%
Spacing       10%
Context       15%
```

특히 **NumberScore와 ContextScore의 비중을 높게 설정**하는 것을 권장한다.

---

# 12. Heading Candidate 방식

모든 block을 LLM에 보내지 않는다.

예:

```text
전체 block
20,000
 ↓
Python Rule
 ↓
heading candidate
1,000
 ↓
Local LLM
 ↓
최종 heading
```

이렇게 해야 처리속도와 GPU 자원 사용량을 동시에 관리할 수 있다.

---

# 13. Local LLM의 역할 확대

현재 LLM의 핵심 역할은 문장 복원이다.

이를 다음과 같이 확대한다.

## 역할 1

### Heading Classification

```text
CHAPTER
SECTION
SUBSECTION
BODY
TABLE_CAPTION
FIGURE_CAPTION
```

---

## 역할 2

### Paragraph Boundary

두 block이 하나의 문단인지 판정.

---

## 역할 3

### Broken Text Repair

현재 기능 유지.

---

## 역할 4

### Structural Validation

문서 hierarchy의 이상 여부 판단.

---

## 역할 5

### Ambiguous Classification

Python rule로 확실하지 않은 경우만 LLM에 전달.

---

# 14. LLM은 "최종 데이터 생성기"가 아니라 "판정기"로 사용

매우 중요한 원칙이다.

LLM에게 다음을 맡기지 않는다.

```text
PDF 원문 생성
PDF 원문 재작성
내용 요약
임의 문장 보완
```

LLM은 다음만 수행한다.

```text
분류
복원
판정
검증
```

특히 원문 텍스트는 Python에서 확보한 값을 원본으로 유지한다.

---

# 15. LLM 구조 판정 입력

LLM에 단순 text만 전달하지 않는다.

다음 metadata를 같이 전달한다.

```json
{
  "id": 1024,
  "text": "2.3 전력 변환 장치",

  "page": 15,

  "fontSize": 12.0,
  "bodyFontSize": 10.0,
  "relativeFontSize": 1.2,

  "boldRatio": 1.0,

  "x0": 72,
  "y0": 130,

  "spaceBefore": 18,
  "spaceAfter": 12,

  "number": "2.3",
  "numberDepth": 2,

  "previousHeading": "2. 전력계통",
  "nextHeadingCandidate": "2.4 전력 저장장치"
}
```

이렇게 해야 LLM이 문서의 구조를 제대로 판단할 수 있다.

---

# 16. LLM 출력은 반드시 JSON

Local LLM이 JSON/structured output을 지원한다면 이를 사용하는 것을 권장한다.

예:

```json
{
  "category": "SECTION",
  "confidence": 0.97,
  "reasonCodes": [
    "NUMBER_PATTERN",
    "FONT_RELATIVE_SIZE",
    "BOLD",
    "CONTEXT"
  ]
}
```

자연어:

```text
이 문장은 절 제목으로 판단됩니다...
```

형태로 받는 것보다 훨씬 안정적이다.

---

# 17. Header/Footer 자동 제거

현재 LLM prompt에는 머리말/꼬리말 제거 지시가 포함되어 있다.

그러나 이것은 LLM에 의존하기보다 Python에서 먼저 처리해야 한다.

전체 페이지를 대상으로:

```text
상단 영역
하단 영역
```

의 텍스트를 수집한다.

그리고 반복 횟수를 계산한다.

예:

```text
"대한민국 해군" → 110 / 120 pages
"보고서 번호 XXX" → 115 / 120 pages
```

이면 header/footer 후보가 된다.

---

# 18. Header/Footer 제거 시 주의점

반복 문자열이라고 무조건 삭제하면 안 된다.

예:

```text
2. 시스템 설계
```

가 여러 페이지에 반복될 수 있다.

따라서 다음을 함께 판단한다.

```text
위치
+
반복성
+
font
+
bbox
+
번호체계
```

본문 영역에서 발견된 동일 문장은 삭제하지 않는다.

---

# 19. Page Number 처리

다음 패턴을 별도로 검출한다.

```text
25
- 25 -
Page 25
Page 25 of 120
25 / 120
```

페이지 가장자리에서 반복되는 숫자 block은 footer 후보로 분류한다.

---

# 20. 다단 PDF Reading Order 개선

현재 코드의:

```python
blocks = sorted(
    blocks,
    key=lambda b: b.get("bbox", [0,0,0,0])[1]
)
```

방식은 단순 Y축 정렬이다.

2단 문서에서는 오류가 발생할 수 있다.

따라서:

```text
X 좌표 clustering
 ↓
Column detection
 ↓
Column index
 ↓
Y sorting
```

방식으로 개선한다.

최종 sorting key:

```python
(column_index, y0, x0)
```

를 기본으로 한다.

---

# 21. 표는 별도 데이터로 유지

표는 일반 텍스트로 합치지 않는다.

현재 코드의 `find_tables()` 기반 구조는 유지한다.

최종 JSON에서는:

```json
{
  "contentType": "table",
  "page": 25,
  "bbox": [72, 300, 520, 480],
  "tableData": [
    ["구분", "수량", "비고"],
    ["A", "10", "-"]
  ]
}
```

형태로 유지한다.

---

# 22. 표 Caption 연결

다음과 같은 문장이 표 바로 위에 있으면:

```text
표 3-2 전력계통 구성
```

이를 table caption으로 연결한다.

최종:

```json
{
  "contentType": "table",
  "caption": "표 3-2 전력계통 구성",
  "page": 25
}
```

으로 저장한다.

---

# 23. 그림은 별도 데이터로 유지

현재처럼 image asset을 저장하는 구조는 유지한다.

최종 JSON:

```json
{
  "contentType": "image",
  "page": 27,
  "assetPath": ".assets/images/sample/img_p27_1.png",
  "caption": "그림 3-5 전력변환 구성"
}
```

이미지 자체를 본문 텍스트로 변환하지 않는다.

---

# 24. OCR은 이번 버전에서 제외

이번 개발에서는 OCR을 처리하지 않는다.

따라서 최초 단계에서 PDF의 text layer 상태를 검사한다.

예:

```text
PDF
 ↓
PyMuPDF text extraction
 ↓
텍스트 정상 추출?
 ├─ YES → 정상 처리
 └─ NO  → OCR 미지원 오류
```

사용자에게는 명확하게:

```text
이 문서는 OCR PDF이므로 현재 버전에서는 처리할 수 없습니다.
```

라고 반환한다.

---

# 25. OCR 미적용의 장점

OCR을 제외하면 개발 범위를 크게 줄일 수 있다.

불필요한 기능:

```text
OCR engine
OCR language model
OCR confidence
image preprocessing
deskew
rotation correction
character recognition
```

을 개발하지 않아도 된다.

따라서 현재 시스템은 **고품질 Text PDF의 구조 분석에 집중**할 수 있다.

---

# 26. 문단 복원 로직 개선

현재는 문장이 특정 종결 문자로 끝나지 않으면 다음 block과 합치는 구조다.

이 방식은 기술문서에서 오류 가능성이 있다.

예:

```text
전력 공급이 가능
하다
```

와

```text
전력 공급 방식
다음 장에서는...
```

을 단순 종결문자만으로 판단하면 오류가 발생할 수 있다.

따라서:

```text
Font
+
x position
+
line spacing
+
block spacing
+
column
+
heading 여부
+
문장 연결성
```

을 함께 사용한다.

---

# 27. LLM 문장 복원의 범위 제한

현재 LLM prompt는 원문 보존 원칙을 명시하고 있으므로 방향은 적절하다.

다만 더욱 안전하게 하기 위해:

```text
Python 원문
 ↓
LLM 복원
 ↓
원문 token 비교
 ↓
변경 발생?
 ├─ NO → 승인
 └─ YES → 원문 fallback
```

구조를 권장한다.

---

# 28. Text Conservation Validation

LLM이 문장을 자연스럽게 만들기 위해 원문에 없는 단어를 추가할 수 있다.

예:

```text
원문:
본 시스템은 전력 공급 장치이다.

LLM:
본 시스템은 안정적인 전력 공급 장치이다.
```

따라서 LLM 결과를 그대로 저장하지 않고 검증한다.

검증 대상:

```text
추가 token
삭제 token
단어 순서
하이픈 처리
숫자
단위
기호
```

특히 기술문서에서는 다음이 변경되면 안 된다.

```text
10 ton
10-ton
MIL-STD-881
MQ-9B
AAG
EMALS
MVDC
```

---

# 29. 숫자/기술용어 보존 검증

LLM 결과와 원문에서 다음을 별도로 비교한다.

```text
숫자
단위
알파벳 대문자
모델명
규격번호
약어
```

예:

```text
10 ton
5 MW
400 V
MIL-STD-881F
MQ-9B
```

가 변경되면 LLM 결과를 reject하고 원문으로 fallback한다.

---

# 30. Confidence 구조

현재 모든 결과에:

```python
"confidence": 1.0
```

이 들어가는 것은 개선해야 한다.

최종적으로:

```json
{
  "confidence": 0.96,
  "confidenceDetail": {
    "layout": 0.95,
    "font": 0.92,
    "numbering": 1.0,
    "llm": 0.97
  }
}
```

형태를 권장한다.

---

# 31. JSON이 최종 산출물이므로 JSON Schema를 먼저 설계

Excel을 사용하지 않으므로 개발의 중심은 **JSON Schema**가 되어야 한다.

권장 구조:

```json
{
  "schemaVersion": "2.0",

  "document": {
    "fileName": "sample.pdf",
    "pageCount": 120,
    "parserVersion": "2.0",
    "ocr": false
  },

  "profile": {
    "bodyFontSize": 10.0,
    "fontClusters": [],
    "numberingPatterns": []
  },

  "rows": []
}
```

---

# 32. Row 데이터 구조

각 추출 객체는 다음 구조를 권장한다.

```json
{
  "seq": 15,
  "page": 25,

  "category": "SECTION",

  "hierarchy": {
    "chapter": "3. 전력계통",
    "section": "3.2 MVDC",
    "subsection": null
  },

  "text": "3.2 MVDC",

  "contentType": "text",

  "bbox": [72, 130, 450, 150],

  "font": {
    "family": "MalgunGothic-Bold",
    "size": 12.0,
    "relativeSize": 1.2,
    "boldRatio": 1.0
  },

  "structure": {
    "number": "3.2",
    "numberDepth": 2,
    "headingScore": 0.96
  },

  "confidence": 0.97,

  "status": "미검토"
}
```

---

# 33. JSON은 "앱 데이터"와 "디버깅 데이터"를 분리하는 것이 좋음

자체 앱에서 실제로 사용하는 데이터와 개발용 분석 metadata를 한 JSON에 모두 넣으면 데이터가 불필요하게 커질 수 있다.

따라서 두 가지 JSON을 권장한다.

## Production JSON

앱에서 사용하는 데이터.

```text
document
rows
hierarchy
text
page
contentType
assetPath
confidence
```

## Debug JSON

개발/검증용.

```text
bbox
font
relativeFont
headingScore
feature scores
LLM response
reasonCodes
processing time
```

이렇게 하면 자체 앱의 데이터 구조를 깔끔하게 유지할 수 있다.

---

# 34. 권장 Production JSON

```json
{
  "schemaVersion": "2.0",

  "document": {
    "fileName": "보고서.pdf",
    "pageCount": 120
  },

  "rows": [
    {
      "seq": 1,
      "page": 5,
      "category": "CHAPTER",
      "hierarchy": "1. 시스템 개요",
      "text": "1. 시스템 개요",
      "contentType": "text",
      "confidence": 0.99
    },

    {
      "seq": 2,
      "page": 5,
      "category": "SECTION",
      "hierarchy": "1. 시스템 개요 > 1.1 목적",
      "text": "1.1 목적",
      "contentType": "text",
      "confidence": 0.98
    },

    {
      "seq": 3,
      "page": 5,
      "category": "BODY",
      "hierarchy": "1. 시스템 개요 > 1.1 목적",
      "text": "본 문서의 목적은...",
      "contentType": "text",
      "confidence": 0.99
    }
  ]
}
```

이 JSON을 자체 앱에서 직접 import하면 된다.

---

# 35. Hierarchy는 문자열보다 구조형으로 저장하는 것을 권장

기존:

```text
"1. 시스템 개요 > 1.1 목적 > 1.1.1 범위"
```

도 제공할 수 있지만 앱 내부 데이터는 다음이 더 좋다.

```json
{
  "chapter": {
    "number": "1",
    "title": "시스템 개요"
  },

  "section": {
    "number": "1.1",
    "title": "목적"
  },

  "subsection": {
    "number": "1.1.1",
    "title": "범위"
  }
}
```

장/절/항별 filtering, 검색, UI tree 생성이 쉬워진다.

---

# 36. 자체 앱 연동을 고려한 ID

각 row에 고유 ID를 부여한다.

예:

```json
{
  "id": "sample-p025-s00015"
}
```

또는 UUID를 사용한다.

다만 PDF가 다시 파싱되었을 때 동일한 콘텐츠를 추적해야 한다면 deterministic ID도 고려할 수 있다.

권장:

```text
documentId
+
page
+
seq
```

기반 ID.

---

# 37. Asset 관리

표와 이미지는 JSON 안에 binary 데이터를 넣지 않는다.

이미지는:

```json
{
  "contentType": "image",
  "assetPath": ".assets/images/sample/img_p27_1.png"
}
```

형태로 유지한다.

자체 앱에서는 JSON을 읽은 뒤 assetPath를 이용해 표시한다.

---

# 38. JSON 저장 구조

권장 폴더 구조:

```text
workspace/
│
├─ documents/
│  └─ sample/
│     ├─ source/
│     │  └─ sample.pdf
│     │
│     ├─ output/
│     │  ├─ sample.json
│     │  └─ sample.debug.json
│     │
│     └─ assets/
│        ├─ images/
│        └─ tables/
```

현재 코드의 `.assets/images/...` 구조는 유지할 수 있다.

---

# 39. 앱에서 필요한 최소 JSON 데이터

자체 앱이 실제 사용하는 데이터라면 다음 정보가 핵심이다.

```text
id
seq
page
category
chapter
section
subsection
text
contentType
assetPath
confidence
status
```

반면 다음은 Debug JSON으로 보내는 것을 권장한다.

```text
bbox
font
fontSize
boldRatio
headingScore
numberPattern
LLM response
processing time
```

---

# 40. Processing Status

앱에서 처리 상태를 관리할 수 있도록 JSON에 metadata를 둔다.

예:

```json
{
  "processing": {
    "status": "completed",
    "startedAt": "...",
    "completedAt": "...",
    "parserVersion": "2.0"
  }
}
```

오류 발생 시:

```json
{
  "processing": {
    "status": "failed",
    "errorCode": "TEXT_LAYER_NOT_FOUND",
    "message": "OCR PDF는 현재 지원하지 않습니다."
  }
}
```

---

# 41. OCR PDF 처리 정책

이번 버전에서는 OCR을 하지 않는다.

따라서 PDF 입력 직후 다음 검사를 수행한다.

```text
PDF Open
 ↓
각 페이지 text 추출
 ↓
평균 text length 계산
 ↓
정상 Text PDF?
 ├─ YES → 처리
 └─ NO → 실패
```

단, 문서 전체가 아니라 일부 페이지만 이미지인 Hybrid PDF는 정책을 별도로 정해야 한다.

권장 초기 정책:

> **문서 전체가 정상적인 text layer를 가지고 있어야 처리한다.**

---

# 42. Hybrid PDF

예:

```text
1~100 페이지 → Text
101~105 → Image
106~120 → Text
```

현재 버전에서는 OCR을 지원하지 않으므로 다음 중 하나를 선택해야 한다.

### 권장

문서 전체를 실패 처리하지 않고 해당 페이지를:

```json
{
  "page": 103,
  "status": "unsupported",
  "reason": "NO_TEXT_LAYER"
}
```

로 남긴다.

이 방식이 자체 앱에서 가장 관리하기 쉽다.

---

# 43. 최종 Architecture

```text
                    PDF
                     │
                     ▼
             ┌───────────────┐
             │ Text Layer    │
             │ Validation    │
             └───────┬───────┘
                     │
             ┌───────┴────────┐
             │                │
          정상 Text        OCR/Image
             │                │
             ▼                ▼
       PDF Parser          Unsupported
             │
             ▼
      Document Profiler
             │
     ┌───────┼─────────┐
     ▼       ▼         ▼
   Font   Numbering   Layout
     │       │         │
     └───────┼─────────┘
             ▼
     Heading Candidates
             │
             ▼
       Local LLM
     Structure Judge
             │
             ▼
       Hierarchy
       Builder
             │
       ┌─────┴──────┐
       ▼            ▼
   Paragraph      Table/Image
     Repair         Metadata
       │            │
       └─────┬──────┘
             ▼
        Validation
             │
       ┌─────┴─────┐
       ▼           ▼
  Production    Debug JSON
     JSON
       │
       ▼
   자체 개발 앱
```

---

# 44. 기존 코드에서 우선 수정해야 할 부분

## 1순위

현재의 고정 폰트 판정 제거.

```python
if max_size > 14 ...
```

대신:

```python
profile = build_document_profile(...)

features = extract_heading_features(
    block,
    profile,
    previous_block,
    next_block
)

score = calculate_heading_score(features)
```

---

## 2순위

번호 체계 parser 추가.

```python
parse_numbering(text)
```

결과:

```python
{
    "number": "2.1.3",
    "depth": 3,
    "style": "decimal"
}
```

---

## 3순위

Header/Footer detector.

```python
detect_repeated_headers_footers(doc)
```

---

## 4순위

Column detector.

```python
detect_columns(page)
```

---

## 5순위

LLM Heading Classifier.

```python
classify_heading_with_llm(candidate, context)
```

---

## 6순위

Hierarchy validator.

```python
validate_hierarchy(rows)
```

---

## 7순위

Text conservation validator.

```python
validate_llm_output(original, refined)
```

---

# 45. 기존 LLM 문장복원 로직의 개선

현재 코드는 여러 block을 합쳐 LLM에 전달하는 방식이다.

이 방식 자체는 유지할 수 있다.

다만 다음을 추가한다.

```text
Before
Target
After
+
page
+
font
+
bbox
+
contentType
+
heading status
```

그리고 LLM은 다음 작업만 수행한다.

```text
줄바꿈 복원
불필요한 공백 제거
명백한 line-break hyphen 복원
```

---

# 46. LLM 호출을 3개 기능으로 분리

하나의 `refine_text_with_llm()`에 모든 기능을 넣지 않는 것을 권장한다.

```text
llm_heading_classifier.py
llm_paragraph_repair.py
llm_structure_validator.py
```

로 분리한다.

장점:

- Prompt 독립 관리
- 모델 교체 용이
- 성능 측정 용이
- 오류 원인 분석 용이
- 기능별 temperature 설정 가능

---

# 47. Local LLM 모델 운영 전략

Local LLM이 이미 구축되어 있으므로 문서 처리 pipeline에서는 하나의 모델을 모든 작업에 사용하기보다 작업 특성에 따라 호출량을 조절한다.

권장:

```text
Python Rule
 ↓
확실한 block → LLM 호출 없음

애매한 Heading → LLM
애매한 Paragraph → LLM
구조 이상 → LLM
```

즉 **LLM은 판단이 필요한 부분에만 사용한다.**

---

# 48. GPU 처리량 최적화

현재 코드에는:

```python
ThreadPoolExecutor(max_workers=4)
```

가 적용되어 있다.

하지만 Local LLM GPU 환경에서는 4개 동시 요청이 항상 빠른 것은 아니다.

따라서 다음을 benchmark한다.

```text
1 worker
2 workers
4 workers
```

측정:

```text
PDF 전체 처리시간
LLM tokens/sec
GPU utilization
VRAM
오류율
```

그리고 최적값을 고정한다.

---

# 49. JSON 중심 Quality Metrics

Excel이 없으므로 결과 검증도 JSON 기준으로 만든다.

예:

```json
{
  "quality": {
    "headingAccuracy": 0.96,
    "hierarchyAccuracy": 0.95,
    "textConservation": 0.995,
    "tableExtraction": 0.98,
    "headerFooterRemoval": 0.99
  }
}
```

이를 Debug JSON에 저장한다.

---

# 50. 개발 테스트용 PDF Dataset

OCR을 제외하므로 다음 유형의 **Text PDF**를 중심으로 구성한다.

```text
1. 군사 기술문서
2. 조선 기술문서
3. 규격서
4. 연구보고서
5. 사업보고서
6. 표준문서
7. 표가 많은 문서
8. 2단 문서
9. 폰트가 불규칙한 문서
10. 번호체계가 복잡한 문서
```

최소 20개 이상의 PDF를 테스트하는 것을 권장한다.

---

# 51. 개발 목표 성능

초기 목표는 다음처럼 설정하는 것이 적절하다.

| 항목 | 목표 |
|---|---:|
| Text extraction | ≥ 99% |
| Heading classification | ≥ 95% |
| Hierarchy accuracy | ≥ 95% |
| Header/Footer removal | ≥ 98% |
| LLM text conservation | ≥ 99% |
| Table extraction | 문서 유형별 측정 |
| OCR | 미지원 |

단, 이 수치는 개발 목표이지 현재 코드의 실제 성능을 의미하지 않는다.

실제 성능은 Ground Truth를 만든 후 측정해야 한다.

---

# 52. 가장 중요한 개발 원칙

이번 버전에서는 다음 원칙을 명확히 한다.

## 원칙 1

> PDF의 물리적 정보는 Python이 담당한다.

```text
bbox
font
size
position
page
table
image
```

## 원칙 2

> 문서의 의미적 구조가 애매할 때 Local LLM을 사용한다.

```text
장/절/항
문단 경계
구조 오류
```

## 원칙 3

> LLM은 원문을 임의로 변경할 수 없다.

```text
LLM output
 ↓
Validation
 ↓
Fail → Original fallback
```

## 원칙 4

> 최종 데이터는 JSON Schema를 기준으로 관리한다.

Excel은 사용하지 않는다.

## 원칙 5

> OCR은 이번 개발 범위에서 제외한다.

---

# 53. 최종 권장 데이터 흐름

```text
PDF
 ↓
Text Layer Check
 ↓
Document Profile
 ↓
Header/Footer Detection
 ↓
Column Detection
 ↓
Block Extraction
 ↓
Numbering Detection
 ↓
Heading Feature Extraction
 ↓
Heading Candidate
 ↓
Local LLM Classification
 ↓
Hierarchy Builder
 ↓
Paragraph Reconstruction
 ↓
Table/Image Association
 ↓
LLM Validation
 ↓
Python Validation
 ↓
Production JSON
 +
Debug JSON
 ↓
자체 개발 앱
```

---

# 54. 기존 코드 대비 핵심 개선점 요약

| 기능 | 현재 | 고도화 |
|---|---|---|
| PDF 추출 | PyMuPDF | 유지 |
| 폰트 분석 | block별 max size | 문서 전체 profiling |
| 장/절/항 | 고정 font threshold | Multi-feature + LLM |
| 번호 체계 | 제한적 | 정규식/Parser 기반 |
| Header/Footer | LLM prompt 의존 | 통계 기반 자동 탐지 |
| 다단 | Y 정렬 | Column detection |
| 표 | find_tables | 유지 + caption 연결 |
| 이미지 | 추출 | 유지 + caption 연결 |
| 문단 복원 | LLM | Layout + LLM |
| 원문 검증 | 글자 수 | token/숫자/기술용어 검증 |
| Confidence | 사실상 1.0 | 단계별 confidence |
| OCR | 없음 | **계속 미지원** |
| 출력 | JSON | **Structured Production JSON + Debug JSON** |
| Excel | 가능성 | **사용하지 않음** |
| 앱 연동 | JSON 활용 | **JSON Schema 중심으로 설계** |

---

# 55. 최종 결론

현재 코드에서 가장 중요한 개선 대상은 **PDF 추출 자체가 아니라 "PDF 구조를 이해하는 방식"**이다.

특히 현재의:

```text
14pt → 장
12pt → 절
10pt → 항
```

이라는 절대 폰트 기준을 제거하는 것이 1순위다.

대신:

```text
PDF 전체 Font Profile
+
Relative Font Size
+
Numbering
+
Indent
+
Spacing
+
Bold
+
Block Context
```

를 이용해 제목 후보를 만들고, 애매한 경우 Local LLM이 주변 block과 hierarchy를 함께 보고 최종 판정하도록 한다.

그리고 최종 결과는 Excel을 거치지 않고:

```text
Production JSON
```

으로 바로 자체 개발 앱에 전달한다.

개발용 정보는:

```text
Debug JSON
```

으로 별도 보관한다.

또한 OCR은 이번 버전에서 명확히 제외하여 시스템의 목표를:

> **"고품질 Text-based PDF를 대상으로 문서 구조를 최대한 정확하게 복원하고, Local LLM을 활용하여 장·절·항·문단의 의미적 구조까지 판단한 뒤 자체 앱에서 바로 사용할 수 있는 Structured JSON을 생성하는 PDF 구조화 엔진"**

으로 정의하는 것이 가장 적절하다.

---

# 56. 권장 개발 순서

### Phase 1 — JSON Schema 확정

```text
Production JSON
Debug JSON
Error JSON
```

먼저 확정한다.

### Phase 2 — Document Profiler

```text
font
body font
numbering
indent
spacing
```

구현.

### Phase 3 — Heading Detector

```text
Multi-feature score
```

구현.

### Phase 4 — LLM Heading Classifier

애매한 제목만 LLM 처리.

### Phase 5 — Header/Footer + Column

Reading order와 반복 영역 개선.

### Phase 6 — Paragraph Repair

기존 LLM 기능 개선.

### Phase 7 — Validation

```text
Text Conservation
Number/Unit Conservation
Hierarchy Validation
```

추가.

### Phase 8 — App Integration

Production JSON을 자체 앱의 데이터 구조에 연결.

### Phase 9 — Benchmark

20개 이상의 실제 Text PDF를 이용해 정확도를 검증.

---

## 최종 권장 Architecture

```text
┌──────────────────────┐
│       Text PDF       │
└──────────┬───────────┘
           ↓
┌──────────────────────┐
│ Text Layer Validation│
└──────────┬───────────┘
           ↓
┌──────────────────────┐
│  Document Profiler   │
│ Font / Layout / Num  │
└──────────┬───────────┘
           ↓
┌──────────────────────┐
│ Header / Footer      │
│ Column Detection     │
└──────────┬───────────┘
           ↓
┌──────────────────────┐
│ Block Feature        │
│ Extraction           │
└──────────┬───────────┘
           ↓
┌──────────────────────┐
│ Heading Candidate    │
│ Detection            │
└──────────┬───────────┘
           ↓
┌──────────────────────┐
│ Local LLM            │
│ Structure Classifier │
└──────────┬───────────┘
           ↓
┌──────────────────────┐
│ Hierarchy Builder    │
└──────────┬───────────┘
           ↓
     ┌─────┴─────┐
     ↓           ↓
┌──────────┐ ┌──────────┐
│Paragraph │ │Table /   │
│Repair    │ │Image     │
└────┬─────┘ └────┬─────┘
     └──────┬──────┘
            ↓
┌──────────────────────┐
│ Validation Engine    │
│ Python + Local LLM   │
└──────────┬───────────┘
            ↓
      ┌─────┴─────┐
      ↓           ↓
┌──────────┐ ┌──────────┐
│Production│ │  Debug   │
│  JSON    │ │  JSON    │
└────┬─────┘ └──────────┘
     ↓
┌──────────────────────┐
│    자체 개발 앱     │
└──────────────────────┘
```

이 구조를 기준으로 개발하면 **현재 코드의 상당 부분을 재사용하면서도 문서별 폰트 차이와 복잡한 장·절·항 구조에 훨씬 강한 PDF 구조화 엔진으로 발전시키는 것이 가능하다.**
