# PDF 문서 구조·계층 완전 추출 고도화 개발계획

## 1. 문서 목적

대상 코드 `pdf_extractor-24.py`를 기반으로 **PDF의 시각적 배치와 문서 논리를 최대한 보존하면서 블록별 계층(Chapter/Section/Subsection/Body), 머리말·꼬리말, 페이지 번호, 표·그림·캡션, 다단 편집, 목록, 문장 단위 경계를 안정적으로 추출**하기 위한 고도화 개발계획이다.

> 중요: PDF에는 본래 HTML/Word와 같은 완전한 문서 구조가 저장되어 있지 않은 경우가 많다. 따라서 목표는 "모든 PDF에서 수학적으로 100% 복원"이 아니라 **원본 PDF의 텍스트·좌표·폰트·선·이미지·번호 체계에서 얻을 수 있는 증거를 최대한 보존하고, 여러 증거를 결합하여 구조를 추론하며, 불확실한 부분은 임의 수정하지 않고 검토 대상으로 남기는 것**으로 정의한다.

---

# 2. 현재 코드 진단

## 2.1 현재 아키텍처

현재 코드는 이미 다음과 같은 다단계 파이프라인을 갖고 있다.

1. 텍스트 레이어 검사
2. 문서 언어 추정
3. 폰트/본문 폰트 프로파일링
4. 반복 머리말·꼬리말 탐지
5. PyMuPDF 기반 텍스트 블록/라인/Span 추출
6. 표 탐지 및 표 내부 텍스트 제거
7. 이미지 추출
8. 2단 컬럼 감지 및 읽기 순서 정렬
9. 라인 → Sub-block 분할
10. 번호 체계 파싱
11. 폰트·굵기·번호·들여쓰기·여백 기반 Heading Score
12. CHAPTER / SECTION / SUBSECTION / BODY / AMBIGUOUS 분류
13. LLM을 이용한 모호한 블록 분류
14. Rule 기반 텍스트 병합 및 LLM 기반 텍스트 복원
15. 표/그림 Caption 연결
16. 계층 재구성
17. 번호 연속성 검증
18. 문자 단위 정합성(Ledger) 계산
19. JSON 및 Debug JSON 출력

현재 구현은 이미 단순 `get_text()` 방식보다 상당히 고도화되어 있다.

---

# 3. 핵심 문제점

## 3.1 가장 큰 문제: "분류"와 "계층"이 분리되어 있지 않음

현재는 Heading을 CHAPTER/SECTION/SUBSECTION으로 분류한 뒤 곧바로

```text
current_chapter
current_section
current_subsection
```

상태를 갱신한다.

이 방식은 3단계 구조에는 간단하지만 다음 문서에서 취약하다.

- 4단계 이상 구조
- 1 → 1.1 → 1.1.1 → 1.1.1.1
- 번호 없는 제목
- 제목 스타일이 동일한 문서
- Chapter 없이 Section부터 시작하는 문서
- Appendix/Annex 구조
- 표준/규격 문서의 Article/Clause/Subclause 구조
- 페이지를 넘어서 이어지는 구조
- 목차와 본문의 번호가 다른 경우

### 개선 방향

**고정 3단계 변수를 폐기하고 Stack 기반 임의 깊이 계층 모델로 변경한다.**

예:

```text
ROOT
 └─ CHAPTER 1
     ├─ SECTION 1.1
     │   ├─ SUBSECTION 1.1.1
     │   └─ SUBSECTION 1.1.2
     └─ SECTION 1.2
         └─ SUBSECTION 1.2.1
```

최종적으로는:

```json
{
  "nodeId": "...",
  "parentId": "...",
  "level": 3,
  "number": "1.1.2",
  "category": "SUBSECTION",
  "title": "...",
  "path": ["1", "1.1", "1.1.2"]
}
```

형태로 관리한다.

---

# 4. 최우선 고도화: PDF 구조를 "블록"이 아니라 "문서 객체"로 모델링

현재 `rows`는 텍스트 추출 결과를 저장하는 데는 적합하지만 구조 복원에는 정보가 부족하다.

## 4.1 권장 객체 계층

```text
Document
 ├─ Page
 │   ├─ Region
 │   │   ├─ Column
 │   │   ├─ Header
 │   │   ├─ Footer
 │   │   └─ Body
 │   │
 │   └─ Block
 │       ├─ Heading
 │       ├─ Paragraph
 │       ├─ List
 │       ├─ Table
 │       ├─ Figure
 │       ├─ Caption
 │       └─ Footnote
 │
 └─ Structure Tree
     ├─ Chapter
     ├─ Section
     ├─ Subsection
     └─ ...
```

즉 **물리적 위치(Physical Layer)**와 **문서 논리(Logical Layer)**를 분리해야 한다.

---

# 5. 2단계 처리 구조로 변경

현재 코드는 페이지를 읽으면서 동시에 분류·계층 갱신까지 수행한다.

이를 다음 구조로 변경한다.

## Phase A — Physical Extraction

PDF에서 원본 정보를 최대한 손대지 않고 추출한다.

```text
PDF
 ↓
Page
 ↓
Span
 ↓
Line
 ↓
Block
 ↓
Table / Image / Drawing
```

각 객체에 다음 정보를 보존한다.

```json
{
  "page": 12,
  "bbox": [x0, y0, x1, y1],
  "text": "...",
  "font": "...",
  "fontSize": 10.5,
  "bold": true,
  "italic": false,
  "color": 0,
  "rotation": 0,
  "lineCount": 3,
  "spanCount": 5,
  "blockType": 0
}
```

## Phase B — Logical Reconstruction

추출된 객체를 이용하여:

```text
Header/Footer
↓
Reading Order
↓
Paragraph
↓
Heading Candidate
↓
Heading Level
↓
Hierarchy Tree
↓
Caption/Table/Figure Relation
↓
Validation
```

순으로 처리한다.

이 구조가 향후 알고리즘 교체와 테스트에 가장 중요하다.

---

# 6. Reading Order 고도화

현재 컬럼 탐지는 사실상 2단 고정 방식이다.

현재 방식의 핵심은 X 좌표 간 큰 간격을 찾아 페이지 중앙 부근에서 분할하는 것이다.

### 한계

- 3단 이상
- 비대칭 2단
- 제목은 전체 폭, 본문은 2단
- 표가 두 컬럼을 가로지름
- 그림이 두 컬럼을 가로지름
- 사이드바
- 각주
- 상단 전체폭 Heading
- 하단 각주 영역

에서 오독할 수 있다.

## 개선

### Column Segmentation

각 블록의:

```text
x0
x1
y0
y1
width
height
```

를 이용하여 X-axis clustering을 수행한다.

권장 단계:

```text
1. Block 수집
2. Table/Figure 제외
3. X projection 생성
4. whitespace valley 탐색
5. column 후보 생성
6. 각 column의 block coverage 계산
7. Y overlap 검증
8. column 수 결정
```

최대 4~5단까지 지원하도록 설계한다.

### 추가 규칙

다음 객체는 컬럼에 강제로 종속시키지 않는다.

- 전체폭 제목
- 전체폭 표
- 전체폭 그림
- 전체폭 Caption
- Header
- Footer

---

# 7. Heading 판정 고도화

현재 Heading Score는 다음 증거를 사용한다.

- 폰트 크기
- Bold
- 번호
- 번호 형식
- 영문 대문자
- Title Case
- 들여쓰기
- 텍스트 길이
- 문장 종결
- 앞쪽 여백

이 접근은 유지하되 **점수 하나로 즉시 확정하지 않는 구조**로 변경한다.

## 7.1 Evidence Vector 도입

```json
{
  "font_score": 0.82,
  "bold_score": 0.95,
  "number_score": 1.0,
  "spacing_score": 0.77,
  "indent_score": 0.42,
  "text_length_score": 0.91,
  "sentence_score": 0.95,
  "continuity_score": 0.88,
  "style_consistency": 0.92
}
```

그리고:

```text
Heading Score
+
Level Score
+
Sequence Score
+
Neighbor Score
+
Document Style Score
```

로 분리한다.

---

# 8. 문서 전체 스타일 학습

현재는 샘플 페이지에서 본문 폰트와 큰 폰트를 찾아 H1/H2를 추정한다.

이것을 **문서 전체의 스타일 프로파일**로 확장한다.

## Style Profile

문서에서 반복되는 스타일을 수집한다.

```text
font family
font size
bold
italic
color
indent
left margin
spacing before
spacing after
line height
alignment
```

예:

```text
Style S1 = Body
Style S2 = Heading 1
Style S3 = Heading 2
Style S4 = Heading 3
Style S5 = Caption
Style S6 = Footnote
```

그리고 Heading Candidate가 나타날 때 해당 스타일과 비교한다.

### 핵심

**"10pt보다 15% 크면 Heading"이라는 절대 기준보다 "이 문서에서 Heading으로 반복 사용되는 스타일인가"를 우선한다.**

---

# 9. 번호 체계 엔진 전면 고도화

현재 번호 파싱은 다양한 패턴을 지원하지만, `depth`를 정적으로 계산하는 방식이다.

개선 대상:

```text
1
1.1
1.1.1
1.1.1.1

A
A.1
A.1.1

I
I.A
I.A.1

Chapter 1
Section 1.1
Article 3
§ 4.2

제1장
제2절
제3조
```

## Sequence Graph 도입

각 Heading을 단순히 이전 Heading과 비교하지 말고 전체 번호 흐름으로 평가한다.

예:

```text
1
1.1
1.2
2
2.1
2.2
```

정상.

반면:

```text
1
1.1
1.4
2
```

이면 `1.4`에 경고를 부여한다.

단, 결번 자체를 오류로 확정하지 않는다.

문서가 의도적으로 번호를 건너뛸 수 있기 때문이다.

---

# 10. Heading Level은 번호만으로 결정하지 않는다

다음 우선순위를 사용한다.

```text
1순위: 문서 내 반복 스타일
2순위: 명시적 번호 깊이
3순위: 상위/하위 Heading 관계
4순위: 폰트 크기
5순위: 여백
6순위: 들여쓰기
7순위: LLM
```

예:

```text
1 Introduction
1.1 Background
1.1.1 Scope
```

번호가 명확하므로 강한 증거.

반면:

```text
Introduction
Background
Scope
```

처럼 번호가 없으면 스타일/공간/위치/문맥을 사용한다.

---

# 11. Header/Footer 탐지 개선

현재 코드는 페이지 상·하단 10%에 위치한 블록과 반복 텍스트를 이용한다.

문제:

- 첫 페이지의 제목이 Header로 오판될 수 있음
- 장 제목이 상단에 반복될 수 있음
- Running Header가 페이지마다 조금씩 달라질 수 있음
- 페이지 번호가 이미지인 경우
- Header가 본문 영역까지 내려오는 경우

## 개선 방법

Header/Footer를 단순 문자열 반복이 아니라 다음 Feature로 판정한다.

```text
Y 위치
반복 페이지 비율
X 위치
폰트 스타일
텍스트 길이
번호 변화
페이지 번호 패턴
본문과의 거리
```

### Running Header 처리

예:

```text
CHAPTER 3 — STRUCTURAL ANALYSIS
CHAPTER 3 — STRUCTURAL ANALYSIS
CHAPTER 3 — STRUCTURAL ANALYSIS
```

는 제거 대상.

그러나:

```text
3 Structural Analysis
```

처럼 문서의 실제 Heading이 페이지 첫 부분에 한 번만 나타나면 유지.

---

# 12. Header/Footer는 "삭제"하지 말고 제외 객체로 보존

현재는 반복 Header/Footer를 발견하면 extraction에서 제외한다.

고도화 버전에서는:

```json
{
  "category": "HEADER",
  "contentType": "header",
  "text": "...",
  "excluded": true,
  "reason": "REPEATED_RUNNING_HEADER"
}
```

처럼 저장한다.

이렇게 하면:

- 원문 복원
- Debug
- 사용자 검토
- 정합성 검증

이 가능해진다.

---

# 13. Paragraph Boundary Engine

현재는:

- Gap
- Upper
- Punctuation
- Sentence End
- Font Size

를 이용한다.

이 구조는 유지하되 **2개 이상의 증거가 일치할 때 경계를 확정하는 방식**으로 변경한다.

예:

```text
Gap + Font change
Gap + Indent change
Sentence end + Large gap
Numbering + Large gap
Heading style + Large gap
```

### 권장 판정

```text
0.00 ~ 0.30 : merge
0.30 ~ 0.60 : ambiguous
0.60 ~ 0.80 : split candidate
0.80 ~ 1.00 : split
```

단일 Rule에 의해 강제 분리하지 않는다.

---

# 14. Line / Span 기반 원문 보존

현재 `_materialize_subblock()`에서 여러 줄을 `" ".join()`으로 합친다.

이 방식은 의미적으로는 편하지만 원본 레이아웃 정보를 잃는다.

개선:

```json
{
  "text": "복원된 문단",
  "physicalLines": [
    {
      "text": "...",
      "bbox": [...]
    },
    {
      "text": "...",
      "bbox": [...]
    }
  ],
  "logicalLines": [...]
}
```

즉:

```text
Physical text
Logical text
Normalized text
```

를 별도로 저장한다.

---

# 15. 텍스트 정규화와 의미 보존 분리

현재 LLM Repair는 줄바꿈/하이픈 등을 제거한다.

이 기능은 유지하되 다음을 분리한다.

```text
RAW
 ↓
LAYOUT_NORMALIZED
 ↓
PARAGRAPH_RECONSTRUCTED
 ↓
RAG_TEXT
```

예:

```text
raw:
inter-
national

layout normalized:
inter-national

paragraph reconstructed:
international
```

각 단계의 결과를 보존하면 잘못된 LLM 수정이 발생해도 원본으로 돌아갈 수 있다.

---

# 16. LLM 사용 위치 재설계

현재 LLM은:

1. AMBIGUOUS Heading 분류
2. 본문 파편 복원

에 사용된다.

이 방향은 적절하다.

그러나 LLM에게 PDF 전체 구조를 맡기면 안 된다.

## 권장 원칙

```text
PDF Geometry = Source of Truth
Rule Engine = Primary Decision
LLM = Ambiguity Resolver
Validation = Final Gate
```

LLM이 임의로:

- 제목 생성
- 내용 요약
- 번호 변경
- 문장 수정
- 계층 생성

을 하지 못하도록 한다.

현재 Repair Prompt가 원문 보존을 강조하는 방향은 유지한다.

---

# 17. LLM 분류 결과에 반드시 구조 검증 추가

현재 LLM이 CHAPTER/SECTION/SUBSECTION을 반환하면 일정 confidence 이상에서 바로 category에 반영한다.

개선:

```text
Rule Candidate
      ↓
LLM Candidate
      ↓
Document Style Validation
      ↓
Number Sequence Validation
      ↓
Parent Validation
      ↓
Neighbor Validation
      ↓
Final Category
```

예:

```text
LLM: CHAPTER
번호: 1.2.3
스타일: Body와 동일
앞뒤: 일반 문장
```

이면 CHAPTER로 확정하지 않고 `AMBIGUOUS` 또는 검토 대상으로 남긴다.

---

# 18. Hierarchy Resolver 신규 개발

가장 중요한 신규 모듈이다.

권장 함수:

```python
resolve_document_hierarchy(candidates)
```

입력:

```text
Heading candidates
Numbering
Style
Page
BBox
Reading order
Previous/next candidate
```

출력:

```text
Structure Tree
```

## Resolver 알고리즘

### Step 1

모든 Heading Candidate를 수집.

### Step 2

번호 깊이를 계산.

### Step 3

스타일별 Level을 계산.

### Step 4

이전/다음 Heading과 관계 계산.

### Step 5

Sequence Graph 생성.

### Step 6

Parent를 결정.

### Step 7

불가능한 구조를 탐지.

### Step 8

Confidence 계산.

### Step 9

최종 Tree 생성.

---

# 19. 4단계 이상 계층 지원

현재:

```text
CHAPTER
SECTION
SUBSECTION
```

중심이다.

이를 다음으로 확장한다.

```text
LEVEL_1
LEVEL_2
LEVEL_3
LEVEL_4
LEVEL_5
...
```

Category는 별도로:

```text
CHAPTER
SECTION
SUBSECTION
SUBSUBSECTION
PARAGRAPH_HEADING
```

등으로 표현할 수 있다.

최종적으로 `level`이 실제 계층을 결정하고 category는 의미적 분류를 나타내도록 한다.

---

# 20. 목차(TOC)를 구조 복원의 핵심 보조자료로 활용

현재 TOC는 주로 지정된 페이지 범위에서 별도로 처리된다.

고도화 버전에서는 TOC를 단순 출력물이 아니라 **본문 Heading 검증용 Reference Tree**로 활용한다.

예:

```text
TOC
1 Introduction
  1.1 Background
  1.2 Scope
2 System
  2.1 Architecture
```

본문에서:

```text
1 Introduction
1.1 Background
1.2 Scope
```

가 발견되면 강한 구조 증거가 된다.

즉:

```text
TOC hierarchy
        +
Body hierarchy
        ↓
Cross validation
```

을 수행한다.

---

# 21. TOC와 본문 번호가 다른 경우

TOC를 절대 기준으로 사용하지 않는다.

다음 우선순위를 사용한다.

```text
본문 명시 번호
>
본문 스타일/레이아웃
>
TOC
>
LLM
```

TOC와 본문이 다르면:

```json
{
  "warning": "TOC_BODY_MISMATCH",
  "status": "review"
}
```

로 남긴다.

---

# 22. Caption 연결 고도화

현재 Caption은 같은 페이지에서 가장 가까운 Table/Image에 연결한다.

문제:

- 같은 페이지에 표가 여러 개
- 그림이 여러 개
- Caption이 위에 있음
- Caption이 다음 페이지에 있음
- Figure와 Table 사이에 텍스트가 존재

## 개선

거리 하나가 아니라:

```text
수직 거리
수평 겹침
좌우 정렬
객체 크기
Caption 번호
Table/Figure 번호
Reading order
```

를 함께 사용한다.

예:

```text
Table 3-2
      ↓
가장 가까운 Table 3-2
```

번호가 일치하면 거리보다 우선한다.

---

# 23. Table 처리 강화

현재 `find_tables()`와 `is_real_table()`을 사용하고 있다.

이 구조는 유지한다.

다만 표 안의 텍스트를 단순히 제거하는 현재 방식에서 다음으로 개선한다.

```text
TABLE
 ├─ Caption
 ├─ Header
 ├─ Row
 │   ├─ Cell
 │   ├─ Cell
 │   └─ Cell
 └─ Footer
```

표의 각 Cell에:

```text
bbox
rowIndex
colIndex
rowSpan
colSpan
text
```

를 저장한다.

---

# 24. 이미지와 그림 번호 분리

현재 이미지는 이미지 객체로 추출하고 작은 이미지가 번호처럼 보이면 Vision을 사용한다.

고도화에서는:

```text
Image Object
Figure Number
Figure Caption
Figure Body
```

를 분리한다.

특히 작은 이미지가 문서 디자인 요소인지 실제 번호인지 판정하는 별도 classifier를 만든다.

Vision 호출은 최후의 수단으로 제한한다.

---

# 25. Footnote / Endnote 추가

현재 구조에서 중요한 누락 영역이다.

Footnote는 일반 Footer와 다르다.

판정 Feature:

```text
페이지 하단
작은 폰트
짧은 줄
상단 본문과 번호 연결
footnote separator line
숫자/기호 marker
```

category:

```text
FOOTNOTE
FOOTNOTE_MARKER
ENDNOTE
```

로 분리한다.

---

# 26. Side Note / Callout / Box 추가

기술문서에는 다음 형태가 자주 존재한다.

```text
NOTE
WARNING
CAUTION
IMPORTANT
REMARK
```

이것을 BODY로 합치면 RAG 검색 품질이 떨어질 수 있다.

따라서:

```text
NOTE
WARNING
CAUTION
CALLOUT
SIDEBAR
```

를 독립 객체로 추출한다.

---

# 27. 표준 문서 특화 번호 체계

기술/규격 PDF를 주 대상으로 한다면 다음을 별도 지원한다.

```text
Chapter
Section
Subsection
Clause
Subclause
Article
Paragraph
Appendix
Annex
Table
Figure
Equation
Note
Warning
```

특히:

```text
3.2.1
3.2.1.1
A.1
A.1.1
Annex A
Appendix B
```

를 안정적으로 처리한다.

---

# 28. Equation 처리

PDF에서 수식은 텍스트 Span이 깨지기 쉽다.

따라서:

```text
Equation Candidate
```

를 별도로 탐지한다.

Feature:

- 중앙 정렬
- 짧은 텍스트
- 숫자
- 수학기호
- 좌우 여백
- Equation 번호 `(3-2)`

등을 사용한다.

가능하면:

```json
{
  "category": "EQUATION",
  "text": "...",
  "number": "(3-2)"
}
```

형태로 보존한다.

---

# 29. 정합성 검증을 문자 수만으로 평가하지 않는다

현재 Ledger는:

```text
raw
body
table
header_footer
page_number
caption
unknown
```

문자 수를 이용해 matchRate를 계산한다.

이는 유용하지만 "구조가 정확한가"를 보장하지 않는다.

## 추가 Quality Metrics

### Text Coverage

```text
추출 문자 / 유효 원문 문자
```

### Block Coverage

```text
추출 Block / 원본 Block
```

### Heading Accuracy

```text
번호 Heading 중 정상 연결 비율
```

### Hierarchy Consistency

```text
부모-자식 관계 오류 비율
```

### Reading Order Score

```text
좌표상 자연스러운 순서 위반 비율
```

### Header Leakage

```text
본문에 잘못 포함된 Header 비율
```

### Table Integrity

```text
원본 Table ↔ 추출 Table 구조 일치율
```

최종:

```text
Extraction Quality Score
```

를 별도로 계산한다.

---

# 30. Confidence 모델 통합

현재 confidence가 여러 단계에서 각각 계산된다.

이를 통합한다.

```json
{
  "confidence": 0.93,
  "detail": {
    "layout": 0.96,
    "style": 0.91,
    "numbering": 1.00,
    "sequence": 0.92,
    "neighbor": 0.88,
    "toc": 0.95,
    "llm": 0.00
  }
}
```

그리고:

```text
>= 0.85 : 확정
0.65~0.84 : 준확정
0.45~0.64 : 검토
< 0.45 : 불확실
```

로 운영한다.

---

# 31. "AMBIGUOUS"를 최종 상태가 아닌 중간 상태로 사용

현재 AMBIGUOUS는 LLM으로 보내는 중간 상태다.

개선:

```text
CANDIDATE
 ↓
RULE_CLASSIFIED
 ↓
AMBIGUOUS
 ↓
LLM_REVIEW
 ↓
STRUCTURE_VALIDATION
 ↓
FINAL
```

즉 LLM 결과를 바로 최종 결과로 사용하지 않는다.

---

# 32. Page Boundary 처리

PDF 페이지가 바뀌었다고 문단이 끝나는 것은 아니다.

다음 페이지 첫 블록이:

```text
소문자
문장 중간
하이픈 연결
동일 폰트
동일 X 위치
작은 Y gap
```

이면 이전 페이지 Paragraph와 연결 후보로 판단한다.

예:

```text
page 10:
The system shall provide reli-

page 11:
able communication...
```

→

```text
The system shall provide reliable communication...
```

로 복원.

단, 다음 페이지에 Heading이 나오면 절대 병합하지 않는다.

---

# 33. Page Header와 실제 Heading 구분

가장 중요한 예외 규칙:

```text
반복됨 + 동일 위치 + 동일 스타일
→ Header 가능성 증가
```

하지만:

```text
첫 등장 + 번호 연속성 + Heading Style
→ 실제 Heading 가능성 증가
```

따라서 반복성만으로 삭제하지 않는다.

---

# 34. 문서 전체 구조를 이용한 후처리

페이지별 처리가 끝난 후 반드시 Global Pass를 수행한다.

```text
Page Extraction
 ↓
Global Heading Collection
 ↓
Global Style Analysis
 ↓
Global Number Sequence
 ↓
TOC Comparison
 ↓
Hierarchy Resolution
 ↓
Header/Footer Recheck
 ↓
Cross-page Paragraph Merge
 ↓
Final Validation
```

현재의 `rebuild_hierarchy()`는 이 Global Pass의 초기 버전으로 볼 수 있다.

---

# 35. 현재 rebuild_hierarchy()의 주요 개선점

현재는:

```text
CHAPTER → current_chapter
SECTION → current_section
SUBSECTION → current_subsection
```

방식이다.

이것을:

```python
stack = []
```

기반으로 변경한다.

예:

```python
def attach_heading(node):
    while stack and stack[-1].level >= node.level:
        stack.pop()

    if stack:
        node.parent_id = stack[-1].id
    else:
        node.parent_id = None

    stack.append(node)
```

이 방식으로 임의 깊이를 지원한다.

---

# 36. ID 체계 개선

현재 ID는:

```text
문서-p페이지-s순번
```

형식이다.

이를 유지하면서 추가로:

```text
nodeId
parentId
blockId
sourceBlockId
```

를 둔다.

예:

```json
{
  "id": "doc-p012-s00042",
  "nodeId": "N-00042",
  "parentId": "N-00031",
  "sourceBlockId": "P12-B17"
}
```

---

# 37. Raw Evidence 보존

최종 JSON에 다음을 가능하면 남긴다.

```json
{
  "source": {
    "page": 12,
    "bbox": [72, 132, 410, 151],
    "rawText": "...",
    "spans": [...],
    "blockIndex": 17
  }
}
```

이 정보가 있어야 추후 잘못된 추출을 PDF 원본과 역추적할 수 있다.

---

# 38. 출력 Schema 권장안

```json
{
  "schemaVersion": "3.0",

  "document": {},

  "profile": {},

  "pages": [],

  "structure": {
    "root": "N-00001",
    "nodes": []
  },

  "rows": [],

  "assets": [],

  "quality": {
    "textCoverage": 0.0,
    "headingConsistency": 0.0,
    "hierarchyConsistency": 0.0,
    "readingOrder": 0.0,
    "headerLeakage": 0.0,
    "tableIntegrity": 0.0,
    "overall": 0.0
  },

  "warnings": []
}
```

---

# 39. 개발 우선순위

## P0 — 반드시 먼저 개발

### 1. Physical / Logical Layer 분리

현재 코드의 가장 큰 구조적 개선점.

### 2. 임의 깊이 Hierarchy Tree

3단 고정 구조 제거.

### 3. Global Heading Resolver

페이지별 판단을 문서 전체 판단으로 변경.

### 4. Reading Order Engine

2단 고정에서 다단/전체폭 객체 지원.

### 5. Header/Footer Global Classifier

반복성 + 위치 + 스타일 기반.

---

# 40. P1 — 정확도 향상

### 6. Document Style Profile

Heading/Body/Caption/Footnote 스타일 자동 학습.

### 7. TOC ↔ Body Cross Validation

### 8. Cross-page Paragraph Reconstruction

### 9. Caption ↔ Table/Figure 관계 분석

### 10. Footnote/Sidebar/Callout

---

# 41. P2 — 고급 기능

### 11. Equation Detection

### 12. 이미지 기반 번호 복원

### 13. Vision 기반 Layout Validation

### 14. 표 Cell 구조 복원

### 15. 품질 점수 시스템

---

# 42. LLM 운영 원칙

현재 코드의 LLM 호출은 `ThreadPoolExecutor(max_workers=max_concurrent)`로 병렬 처리한다.

이 구조는 유지할 수 있으나 문서 구조 정확도가 목표라면 **동시성보다 안정성을 우선**한다.

권장:

```text
Heading Classification : max 1~2
Text Repair            : max 1~2
Vision                 : 1
```

특히 로컬 GPU에서 LLM을 사용하는 환경에서는 과도한 동시 호출을 피한다.

LLM은:

```text
전체 PDF 분석
```

이 아니라:

```text
불확실한 후보만 분석
```

해야 한다.

---

# 43. LLM Prompt 개선

LLM에게 "Heading인가?"만 묻지 말고 후보 정보를 구조화한다.

입력:

```json
{
  "text": "...",
  "page": 12,
  "fontSize": 14,
  "relativeFontSize": 1.4,
  "boldRatio": 1.0,
  "number": "3.2",
  "numberDepth": 2,
  "spaceBefore": 18,
  "spaceAfter": 7,
  "previousHeading": "3.1 ...",
  "nextCandidate": "3.2.1 ...",
  "styleId": "S2"
}
```

출력:

```json
{
  "category": "SECTION",
  "level": 2,
  "confidence": 0.94,
  "reasonCodes": [
    "NUMBER_DEPTH",
    "STYLE_MATCH",
    "SEQUENCE_MATCH"
  ]
}
```

자유로운 자연어 설명은 허용하지 않는다.

---

# 44. 검증 실패 시 절대 원문을 삭제하지 않는다

현재 LLM Repair는 검증 실패 시 원문 target으로 되돌아가는 안전장치가 있다.

이 원칙은 반드시 유지한다.

LLM 결과가:

- 길이 변경
- 숫자 누락
- 약어 누락
- 원문 단어 변경
- 빈 응답

이면:

```text
LLM 결과 폐기
+
RAW/Rule 결과 유지
+
검토 상태 기록
```

한다.

---

# 45. 테스트 체계 신규 구축

정확도 고도화의 핵심은 코드 변경 자체가 아니라 **Golden Dataset**이다.

최소 다음 유형을 확보한다.

```text
01 단일 컬럼
02 2단
03 3단
04 제목 없는 문서
05 번호 없는 제목
06 1/1.1/1.1.1
07 4단계 이상
08 한글 기술문서
09 영문 기술문서
10 한영 혼합
11 표 중심
12 그림 중심
13 Header/Footer
14 Footnote
15 Appendix/Annex
16 스캔+텍스트 혼합
17 페이지 간 문단
18 Equation
19 Sidebar
20 TOC 존재 문서
```

---

# 46. Golden JSON

각 테스트 PDF마다 사람이 검증한 기준 JSON을 만든다.

```text
gold/
 ├─ doc01.json
 ├─ doc02.json
 ├─ doc03.json
 └─ ...
```

자동 비교:

```text
Text
Block Boundary
Heading Category
Heading Level
Number
Parent
Reading Order
Table
Caption
Header/Footer
```

---

# 47. 회귀 테스트

코드 변경 후:

```text
Before
vs
After
```

를 자동 비교한다.

특히 다음이 증가하면 실패 처리:

```text
Heading 오류
Hierarchy 오류
Header leakage
Text loss
Reading order 오류
Table loss
```

단순 문자 수가 증가했다고 품질이 좋아진 것으로 판단하지 않는다.

---

# 48. Debug Visualization 개발

현재 debug JSON에는 bbox/font/reason 등이 포함된다.

이를 발전시켜 페이지 이미지 위에:

```text
CHAPTER = 빨간 박스
SECTION = 주황 박스
SUBSECTION = 노란 박스
BODY = 파란 박스
TABLE = 녹색 박스
IMAGE = 보라 박스
HEADER = 회색 박스
AMBIGUOUS = 점선
```

등으로 표시한다.

핵심은 **사람이 추출 오류를 눈으로 즉시 확인할 수 있어야 한다는 것**이다.

---

# 49. Debug 정보 권장

각 블록에:

```json
{
  "decision": "SECTION",
  "confidence": 0.91,
  "evidence": {
    "number": 1.0,
    "font": 0.88,
    "spacing": 0.92,
    "style": 0.95,
    "sequence": 1.0
  },
  "rejected": [
    "BODY_STYLE"
  ]
}
```

를 기록한다.

이 구조가 향후 알고리즘 튜닝에 매우 중요하다.

---

# 50. 현재 코드에서 즉시 수정해야 할 부분

## 1. `detect_columns_logic()`

현재 2단 중심이므로 다단/전체폭 객체를 지원하도록 독립 모듈화.

## 2. `rebuild_hierarchy()`

3단 고정 상태 변수를 제거하고 Tree/Stack 방식으로 변경.

## 3. `validate_hierarchy()`

번호만 확인하지 말고:

```text
Parent
Level
Style
Sequence
TOC
Neighbor
```

를 함께 검증.

## 4. Header/Footer

반복 문자열만으로 제외하지 말고 객체화.

## 5. `_materialize_subblock()`

Raw physical lines를 보존.

## 6. Heading Score

단일 score가 아니라 Evidence Vector로 변경.

## 7. LLM Classification

LLM 결과를 바로 category에 적용하지 않고 Global Validation 후 확정.

---

# 51. 권장 최종 파이프라인

```text
                    ┌─────────────────┐
                    │      PDF        │
                    └────────┬────────┘
                             ↓
                  ┌────────────────────┐
                  │ Physical Extraction│
                  │ PyMuPDF             │
                  └─────────┬──────────┘
                            ↓
              ┌────────────────────────────┐
              │ Raw Object Store           │
              │ Page/Span/Line/Block/BBox  │
              └────────────┬───────────────┘
                           ↓
          ┌──────────────────────────────────┐
          │ Layout Analysis                  │
          │ Column/Header/Footer/Table/Image │
          └────────────────┬─────────────────┘
                           ↓
          ┌──────────────────────────────────┐
          │ Reading Order Engine              │
          └────────────────┬─────────────────┘
                           ↓
          ┌──────────────────────────────────┐
          │ Paragraph / Block Reconstruction │
          └────────────────┬─────────────────┘
                           ↓
          ┌──────────────────────────────────┐
          │ Heading Candidate Detection      │
          │ Font + Number + Space + Style    │
          └────────────────┬─────────────────┘
                           ↓
          ┌──────────────────────────────────┐
          │ Global Hierarchy Resolver        │
          │ Tree / Sequence / TOC            │
          └────────────────┬─────────────────┘
                           ↓
                 ┌──────────────────┐
                 │ Ambiguity Filter │
                 └────────┬─────────┘
                          ↓
                 ┌──────────────────┐
                 │ Local LLM        │
                 │ Classification    │
                 └────────┬─────────┘
                          ↓
                 ┌──────────────────┐
                 │ Validation Gate  │
                 └────────┬─────────┘
                          ↓
               ┌──────────────────────┐
               │ Final Structure Tree │
               └──────────┬───────────┘
                          ↓
          ┌──────────────────────────────────┐
          │ Quality / Ledger / Regression    │
          └────────────────┬─────────────────┘
                           ↓
                    JSON / RAG / Debug
```

---

# 52. 권장 모듈 구조

현재 단일 Python 파일을 장기적으로 유지하기보다는 다음 구조로 분리하는 것을 권장한다.

```text
pdf_extractor/
│
├─ extractor.py
├─ physical.py
├─ layout.py
├─ reading_order.py
├─ blocks.py
├─ headings.py
├─ numbering.py
├─ hierarchy.py
├─ headers.py
├─ tables.py
├─ figures.py
├─ captions.py
├─ paragraphs.py
├─ llm.py
├─ validation.py
├─ quality.py
├─ schema.py
├─ debug.py
└─ tests/
```

단, 기존 프로젝트의 배포 편의성이 중요하면 초기 단계에서는 하나의 파일을 유지하고 함수 단위로 모듈 경계를 먼저 확립한 뒤 분리한다.

---

# 53. 개발 단계별 구현 순서

## Phase 1 — 구조 기반 정비

- Raw Evidence 보존
- Physical/Logical 분리
- Block ID / Parent ID 추가
- 기존 기능 regression test

## Phase 2 — Layout

- 다단 분석
- 전체폭 객체
- Header/Footer
- Footnote
- Sidebar

## Phase 3 — Heading

- Document Style Profile
- Heading Evidence Vector
- Number Sequence Graph
- Heading Level Resolver

## Phase 4 — Hierarchy

- Stack 기반 Tree
- 임의 깊이
- Parent/Child 검증
- TOC cross validation

## Phase 5 — Text

- Cross-page paragraph
- Hyphenation
- Sentence boundary
- List
- Caption

## Phase 6 — AI

- Ambiguous candidate만 LLM
- 구조화된 JSON 응답
- Validation Gate
- 실패 시 원문 유지

## Phase 7 — Quality

- Golden Dataset
- Regression Test
- Quality Score
- Debug Visualization

---

# 54. 최종 목표 성능 기준

"추출 성공률" 하나로 평가하지 않고 다음을 목표로 한다.

| 항목 | 목표 |
|---|---:|
| 원문 문자 보존 | ≥ 99.5% |
| Reading Order | ≥ 99% |
| Header/Footer 오검출 | ≤ 0.5% |
| Heading 검출 | ≥ 98% |
| Heading Level | ≥ 95% |
| Hierarchy Parent 정확도 | ≥ 95% |
| Table 검출 | ≥ 98% |
| Caption 연결 | ≥ 95% |
| Cross-page paragraph | ≥ 98% |
| LLM hallucination | 0건 목표 |
| 원문 복구 가능성 | 100% |

위 수치는 개발 목표이며 실제 달성 여부는 Golden Dataset을 구축한 후 측정해야 한다.

---

# 55. 가장 중요한 설계 원칙

## 원칙 1

**PDF의 원본 정보를 절대로 조기에 버리지 않는다.**

## 원칙 2

**좌표/폰트/번호/스타일을 하나의 증거로 결합한다.**

## 원칙 3

**페이지 단위 판단보다 문서 전체 판단을 우선한다.**

## 원칙 4

**Heading 분류와 Hierarchy 생성을 분리한다.**

## 원칙 5

**LLM은 결정자가 아니라 모호성 해결자다.**

## 원칙 6

**LLM이 변경한 텍스트는 반드시 원문 대조 검증한다.**

## 원칙 7

**불확실하면 삭제하거나 임의 수정하지 말고 `review` 상태로 보존한다.**

## 원칙 8

**최종 출력과 Debug/Raw Evidence를 분리한다.**

---

# 56. 결론

`pdf_extractor-24.py`는 이미 PyMuPDF 기반의 단순 텍스트 추출기를 넘어 **레이아웃·번호·폰트·표·이미지·Header/Footer·LLM 보정·정합성 검증까지 포함한 Hybrid PDF Extraction 구조**를 갖고 있다.

다만 현재 가장 큰 한계는 **페이지별 Rule 판단 결과를 즉시 `current_chapter/current_section/current_subsection` 상태에 반영하는 구조**이다.

따라서 다음 버전에서는 기능을 계속 추가하기보다 먼저:

```text
Physical Evidence
        ↓
Candidate
        ↓
Global Document Model
        ↓
Hierarchy Tree
        ↓
Validation
        ↓
LLM Ambiguity Resolution
        ↓
Final Output
```

구조로 재설계하는 것이 가장 효과적이다.

특히 **① 임의 깊이 Hierarchy Tree, ② 문서 전체 Style Profile, ③ Global Heading Resolver, ④ 다단 Reading Order, ⑤ Header/Footer 객체화, ⑥ TOC↔본문 검증, ⑦ Raw Evidence 보존**을 P0로 구현하는 것을 권장한다.

이 구조를 적용하면 이후 표·각주·수식·그림·OCR 등 기능을 추가하더라도 기존 구조를 크게 흔들지 않고 확장할 수 있다.
