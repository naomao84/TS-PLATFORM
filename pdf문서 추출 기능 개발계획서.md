# PDF 문서 추출 기능 개발계획서

**대상 시스템**: 폐쇄망 기반 대용량 PDF 계층 구조화 및 RAG 전처리 파이프라인
**문서 버전**: 1.0
**작성 기준일**: 2026-08-21

---

## 1. 개요

### 1.1 목적

외부 네트워크가 차단된 폐쇄망 환경에서 500페이지 이상의 한국어 PDF 문서를 장·절·항 단위로 계층 구조화하고, 사람의 검토를 거쳐 RAG 시스템의 전처리 데이터베이스로 적재하는 데스크톱 애플리케이션을 개발한다.

### 1.2 처리 흐름

```
PDF 입력
  └─ ① 규칙 기반 파싱      (PyMuPDF, 정규식, 타이포그래피)
  └─ ② 계층 인지형 청킹    (절 경계 무침범, 512토큰)
  └─ ③ LLM 판정 보정       (Gemma 4, 모호 구간 8% 이하)
  └─ ④ 엑셀 검토 양식      (자동승인 + 위험 기반 표본)
  └─ ⑤ 검토 결과 반영
  └─ ⑥ 임베딩 및 벡터 DB   (BGE-M3)
      → RAG 검색 가능 상태
```

### 1.3 대상 문서 범위

- **포함**: 디지털 네이티브 PDF (한글/워드 → PDF 변환, PDF 직접 생성)
- **포함**: 다단 편집 문서, 표 포함 문서, 법령·행정 문서 번호체계 문서
- **제외**: 스캔 이미지 기반 PDF — **본 시스템은 OCR을 수행하지 않는다.**
  텍스트 레이어가 없는 문서는 Phase 0 진단 단계에서 처리 불가로 판정하고 사용자에게 반환한다.

### 1.4 성공 기준 (요약)

| 항목 | 목표 |
|---|---|
| 장/절 계층 인식 F1 | ≥ 0.90 |
| 문장 경계 복원 정확도 | ≥ 0.95 |
| 원문 무결성 | 100% (변조 0건) |
| 500p End-to-End 처리 시간 | ≤ 60분 |
| 인간 검토 공수 (500p) | ≤ 4시간 |
| RAG 검색 Recall@5 | ≥ 0.85 |

---

## 2. 시스템 구성

### 2.1 구축 완료 환경 (전제)

| 구분 | 사양 |
|---|---|
| 실행 환경 | 폐쇄망 로컬 워크스테이션 (GPU 탑재) |
| 생성 LLM | Gemma 4 26B A4B (MoE), GGUF 3-bit 양자화 |
| 임베딩 모델 | BGE-M3 (`bge-m3-fp16.gguf`, `bge-m3-Q4_K_M.gguf`) |
| 추론 런타임 | llama-cpp-python (GPU 빌드) |
| 백엔드 | Python + FastAPI |
| 프론트엔드 | Tauri 데스크톱 애플리케이션 |

### 2.2 모델 운용 방침

**Gemma 4 26B A4B (MoE)**

26B 총 파라미터 중 약 4B만 활성화되는 MoE 구조다. 연산량은 4B급이나 **가중치 전량이 메모리에 상주해야 하므로 병목은 연산이 아니라 메모리**다. 따라서 `n_gpu_layers=-1`로 전량 오프로딩을 원칙으로 하며, VRAM이 부족한 경우 부분 오프로딩 대신 컨텍스트 축소(`n_ctx`)를 우선 검토한다.

```python
llm = Llama(
    model_path="./models/gemma-4-26b-a4b-q3.gguf",
    n_ctx=4096,          # 판정형 프롬프트에는 충분
    n_gpu_layers=-1,     # 전량 오프로딩 (MoE 부분 오프로딩은 성능 예측 불가)
    seed=42,             # 재현성 확보 (폐쇄망 감사 요건)
    verbose=False,
)
```

- **thinking 모드 비활성화 필수.** 활성 상태에서는 구조화 출력과 충돌하여 응답에 추론 텍스트가 혼입된다. Phase 3 착수 시 초기 5회 호출 로그로 반드시 확인한다.
- **네이티브 구조화 출력을 사용한다.** Gemma 4는 function calling / structured output을 내장 지원하므로 퓨샷 프롬프팅보다 안정적이다.
- 3-bit 양자화는 MoE 구조에서 특정 전문가에 오차가 집중될 수 있다. Phase 3 게이트에서 JSON 파싱 실패율이 2%를 초과하면 **Gemma 4 QAT Q4_0**으로 교체한다.

**BGE-M3**

| 항목 | 값 |
|---|---|
| 벡터 차원 | 1024 |
| 최대 입력 | 8192 토큰 (본 시스템 청크는 512~768토큰이므로 여유 충분) |
| 언어 | 다국어, 한국어 성능 우수 |
| 풀링 | CLS 풀링 |
| 질의 접두어 | **불필요** (bge-large-en 계열과 달리 instruction prefix 없이 동작) |

```python
embedder = Llama(
    model_path="./models/bge-m3-fp16.gguf",
    embedding=True,
    n_ctx=8192,
    n_batch=512,
    n_gpu_layers=-1,
    verbose=False,
)
```

- **fp16을 기본으로 사용한다.** BGE-M3는 약 568M 파라미터로 fp16 기준 약 1.2GB에 불과하다. 임베딩은 생성보다 양자화 열화에 민감하므로 용량을 아낄 실익이 없다.
- `bge-m3-Q4_K_M.gguf`는 **Gemma 4와 동시 상주가 필요한 경우에 한해** 대체 사용한다.
- 임베딩은 Phase 6(검토 완료 후)에서 수행되므로 생성 LLM과 시점이 분리된다. **동시 로드는 기본적으로 불필요하며, 순차 로드/언로드를 원칙으로 한다.**

**VRAM 예산**

| 단계 | 상주 모델 | 추정 점유 |
|---|---|---|
| Phase 1~2 (파싱/청킹) | 없음 | ~0 |
| Phase 3 (LLM 판정) | Gemma 4 26B Q3 + KV | 약 14~15GB |
| Phase 6 (임베딩) | BGE-M3 fp16 | 약 2GB |

### 2.3 검증 필요 항목 (환경 구축 직후 1회)

- [ ] `create_embedding()` 반환값이 입력당 **단일 1024차원 벡터**인지 확인.
      풀링 타입이 `NONE`으로 설정되면 토큰 단위 2차원 배열이 반환되므로, GGUF 메타데이터의 `pooling_type`이 CLS로 인식되는지 검증한다. 필요 시 명시 지정.
- [ ] 동일 텍스트 2회 임베딩 결과가 완전히 일치하는지 (재현성)
- [ ] Gemma 4 enum 스키마 강제 시 grammar 오버헤드에 따른 지연 증가폭 실측

---

## 3. 설계 원칙

본 시스템의 품질과 신뢰성을 담보하는 4가지 원칙이다. 구현 중 어떤 이유로도 완화하지 않는다.

### 원칙 1 — 단일 스키마

규칙 기반, LLM 판정, 수동 수정의 **모든 처리 경로가 동일한 `Block` 자료구조를 반환한다.** 경로별로 다른 필드명을 사용하면 최종 병합 시점에 조용한 데이터 손실이 발생한다.

### 원칙 2 — LLM은 생성하지 않고 판정만 한다 ★

**LLM은 문서 텍스트를 단 한 글자도 생성하지 않는다.** 다음 세 가지만 판정한다.

| 판정 항목 | 출력 형태 |
|---|---|
| 두 파편이 하나의 문장인가 | `boolean` |
| 병합 시 삽입할 연결자 | `enum: "", " ", "\n"` |
| 이 블록이 속한 장/절 | `enum: 이미 파싱된 ID 목록 중 택1` |

문장 병합은 LLM 출력이 아니라 원문끼리 파이썬이 결합한다(`raw_a + separator + raw_b`).

**효과**
1. **환각 원천 차단** — 선택지 자체가 스키마로 봉쇄되어 없는 장 제목을 만들어낼 수 없다.
2. **원문 무결성 보장** — 법령·규정 문서에서 LLM이 문장을 재작성하는 것은 정제가 아니라 변조다.
3. **속도 5~10배 향상** — 출력 토큰이 30~50개로 축소된다.
4. **감사 추적 가능** — 동일 입력에 동일 판정이 재현되며, 판정 근거가 구조화 데이터로 남는다.

### 원칙 3 — 표는 산문 파이프라인에서 격리한다

`page.find_tables()`로 표 영역을 선탐지하고, 표 bbox와 겹치는 텍스트 블록은 산문 처리에서 완전히 제외한다. 표는 `block_type="table"` 단일 블록으로 TSV 형태를 보존하고 RAG에서 독립 청크로 다룬다. 표를 산문으로 평탄화하면 행·열 관계가 소실되어 수치 오답의 직접 원인이 된다.

### 원칙 4 — 검토는 전수가 아니라 위험 기반 표본

7,500블록 전수 검토는 20시간을 초과하여 실행 불가능하다.

| 대상 | 비율 추정 | 검토 정책 |
|---|---|---|
| 규칙 경로 + 고신뢰 + 원문 무변경 | ~70% | **자동 승인**, 5% 무작위 표본만 검증 |
| 규칙 경로 + 중신뢰 | ~20% | 전수 검토 |
| LLM 판정 개입 블록 | ~8% | **전수 검토 (필수)** |
| 표 / 저신뢰 | ~2% | 전수 검토 |

실 검토 대상 약 2,600행 → **3~4시간**

---

## 4. 데이터 스키마

### 4.1 Block

```python
from dataclasses import dataclass, field
from typing import Optional

@dataclass
class Block:
    # 식별
    block_id: str                      # "{doc_id}:{page:04d}:{idx:03d}"
    page: int
    bbox: tuple                        # (x0, y0, x1, y1)

    # 텍스트 — raw_text는 어떤 단계에서도 수정하지 않는다
    raw_text: str
    clean_text: str                    # 기본값 = raw_text

    # 계층 — 본문 문자열이 아닌 ID를 보유한다
    chapter_id: str = ""               # "C03"
    section_id: str = ""               # "C03-S01"
    paragraph_id: str = ""             # "C03-S01-P02"

    # 분류 및 출처
    block_type: str = "body"           # heading | body | table | caption | header_footer | noise
    source: str = "rule"               # rule | llm | manual
    confidence: float = 1.0

    # 파싱 근거 (디버깅 및 임계값 튜닝용)
    font_size: float = 0.0
    is_bold: bool = False
    indent_x0: float = 0.0
    matched_pattern: Optional[str] = None
    llm_decision: Optional[dict] = None   # LLM 판정 원본 (감사 추적)
```

`chapter_id`/`section_id`를 **ID로 관리하는 것이 핵심**이다. 제목 문자열은 별도 `toc` 테이블에서 ID로 조회한다. 이 구조 덕분에 LLM에게 장 제목 생성 권한을 주지 않고 ID 선택만 시킬 수 있다.

### 4.2 TOC

```python
@dataclass
class TocEntry:
    node_id: str          # "C03-S01"
    level: str            # chapter | section | paragraph
    title: str            # "제1절 암호화 정책"
    parent_id: str        # "C03"
    first_page: int
    source_block_id: str
```

### 4.3 Chunk

```python
@dataclass
class Chunk:
    chunk_id: str
    text: str                          # 임베딩 대상 텍스트 (계층 경로 포함)
    body_text: str                     # 순수 본문
    chapter_id: str
    section_id: str
    pages: list[int]
    block_ids: list[str]
    chunk_type: str                    # prose | table
    token_count: int
    source_mix: dict                   # {"rule": 8, "llm": 1, "manual": 0}
```

---

## 5. 모듈 구조

```
src/
├── core/
│   ├── schema.py          # Block, TocEntry, Chunk
│   ├── store.py           # SQLite 영속화 및 체크포인트
│   └── config.py          # 모든 임계값 (하드코딩 금지)
├── parse/
│   ├── extractor.py       # PyMuPDF 단일 패스 추출
│   ├── layout.py          # 다단 분리, 머리말/꼬리말 제거, 중복 병합
│   ├── tables.py          # find_tables() 기반 표 격리
│   └── hierarchy.py       # 정규식 + 타이포그래피 계층 추론
├── refine/
│   ├── trigger.py         # LLM 판정 대상 선별
│   ├── llm_client.py      # llama-cpp 래퍼, enum 스키마 강제
│   └── merge.py           # 원문 기반 병합 (LLM 출력 미사용)
├── chunk/
│   └── hierarchical.py    # 계층 인지형 청킹
├── export/
│   ├── excel.py           # 검토 양식 생성
│   └── ingest.py          # 검토 결과 반영 및 벡터 DB 적재
├── search/
│   ├── embedder.py        # BGE-M3 래퍼
│   ├── index.py           # FAISS + SQLite FTS5 하이브리드
│   └── retriever.py       # RRF 융합 검색
├── api/
│   └── server.py          # FastAPI + asyncio 워커
└── eval/
    ├── ground_truth.py
    └── metrics.py         # F1, 정확도, 무결성 해시, Recall@k
```

**설정 외부화 원칙**: 폰트 임계값, 신뢰도 컷오프, LLM 호출 상한 등은 전부 `config.py` 또는 YAML 프로파일로 분리한다. 문서 유형별로 다른 값이 필요해질 것이 확실하다.

---

## 6. 개발 일정

총 8주 (Phase 0~6: 7주 + 안정화 1주). 각 Phase 종료 시 **게이트를 통과하지 못하면 다음 단계로 진행하지 않는다.**

---

### Phase 0 — 진단 및 기준선 (Week 1)

#### 0.1 문서 성격 진단기 (2일)

실제 처리 대상 문서 10~20건에 대해 자동 측정한다.

```python
def diagnose(pdf_path: str) -> dict:
    doc = fitz.open(pdf_path)
    n = len(doc)
    sample = list(range(0, n, max(1, n // 30)))   # 최대 30페이지 표본

    return {
        "pages": n,
        "text_ratio": ...,          # 텍스트 레이어 보유 페이지 비율
        "font_variety": ...,        # 고유 (폰트명, 크기) 조합 수
        "median_font": ...,
        "heading_font_gap": ...,    # 상위 5% 폰트 크기 - 중앙값
        "column_count": ...,        # x0 히스토그램 기반 추정 단 수
        "table_pages": ...,         # find_tables() 히트 페이지 수
        "regex_hit_rate": ...,      # 넘버링 정규식 매칭 블록 비율
        "indent_levels": ...,       # 고유 x0 구간 수 (들여쓰기 위계)
    }
```

#### 0.2 트랙 판정

| 진단 결과 | 트랙 | 처리 방침 |
|---|---|---|
| `text_ratio > 0.9` & `heading_font_gap > 2.0` | **A트랙** | 타이포그래피 + 정규식 병용. 표준 경로 |
| `text_ratio > 0.9` & `heading_font_gap < 1.0` | **B트랙** | 폰트 신호 신뢰도 하향. 정규식 + 들여쓰기(x0) 중심 프로파일 적용 |
| `text_ratio < 0.5` | **처리 불가** | 텍스트 레이어 부재. 사용자에게 반환하고 처리 중단 |

B트랙은 한글 워드프로세서에서 변환된 문서에서 흔히 나타난다. `config.py`에 `profile_a.yaml` / `profile_b.yaml`을 분리해 임계값 세트를 전환하는 방식으로 대응한다.

#### 0.3 정답셋 구축 (3일)

대표 문서에서 30페이지를 선정하여 수작업으로 정답을 작성한다.

```jsonl
{"page": 12, "block_idx": 3, "text": "제3장 데이터 보안", "type": "heading", "level": "chapter", "chapter_id": "C03", "section_id": "", "paragraph_id": ""}
{"page": 12, "block_idx": 4, "text": "제1절 암호화 정책", "type": "heading", "level": "section", "chapter_id": "C03", "section_id": "C03-S01", "paragraph_id": ""}
{"page": 12, "block_idx": 5, "text": "데이터를 전송할 때에는 반드시 SSL을 적용한다.", "type": "body", "level": "", "chapter_id": "C03", "section_id": "C03-S01", "paragraph_id": "C03-S01-P01"}
```

**선정 구성**: 정상 페이지 15p + 표 포함 5p + 다단 5p + 계층 모호 구간 5p

이 정답셋이 없으면 이후 모든 개선이 주관적 판단에 의존하게 되고, 목표 달성 여부를 판정할 수단 자체가 사라진다.

#### 0.4 LLM / 임베딩 기준선 실측 (2일)

```python
# 측정 항목 (Gemma 4)
#  - 프롬프트 처리 속도 (문맥 800토큰 기준, tok/s)
#  - enum 스키마 강제 시 생성 속도 및 grammar 오버헤드
#  - 1회 판정 왕복 지연 p50 / p95
#  - 100회 연속 호출 시 지연 변동 및 VRAM 안정성

# 측정 항목 (BGE-M3 fp16)
#  - 512토큰 청크 배치 임베딩 처리량 (chunks/s)
#  - 반환 벡터 차원 및 풀링 정상 동작 확인
#  - 10,000청크 예상 소요 시간
```

#### 게이트 G0

- [ ] 트랙(A/B) 확정 및 프로파일 파일 작성
- [ ] 정답셋 30페이지 완성
- [ ] Gemma 4 판정 1회 지연 p95 실측 완료
- [ ] BGE-M3 반환 벡터 1024차원 단일 벡터 확인
- [ ] `500p 예상 처리시간 = 규칙파싱 + (블록수 × 0.08 × p95) + 임베딩` 산출 → **60분 이내**

60분 초과 시 LLM 호출 상한을 8%→5%로 조정하거나, 판정 프롬프트 문맥을 축소한다.

---

### Phase 1 — 규칙 기반 파서 (Week 2~3)

#### 1.1 단일 패스 추출기

```python
def extract_blocks(pdf_path: str, config) -> Iterator[Block]:
    doc = fitz.open(pdf_path)

    # 폰트 통계는 표본 30페이지로 산출 (전체 순회 시 DICT 추출 비용이 2배)
    stats = _sample_font_stats(doc, sample_size=30)

    running = layout.detect_running_elements(doc, stats)   # 머리말/꼬리말 사전 탐지

    for page_num, page in enumerate(doc):
        table_rects = [t.bbox for t in page.find_tables()]

        page_dict = page.get_text("dict", sort=True)
        blocks = _to_blocks(page_dict, page_num, table_rects, stats)

        blocks = layout.strip_running(blocks, running)
        blocks = layout.split_columns(blocks, page.rect)
        blocks = layout.dedup_overlapping(blocks, iou_threshold=0.9)
        blocks = hierarchy.assign_levels(blocks, stats, config)

        yield from blocks      # 제너레이터 — 500p 전체를 메모리에 적재하지 않는다
```

페이지 단위 처리와 제너레이터 반환으로 메모리 상주를 억제한다. 500페이지 DICT 데이터를 일괄 보유하면 수백 MB~GB 규모가 된다.

#### 1.2 머리말·꼬리말 제거

```python
def detect_running_elements(doc, stats, min_repeat_ratio=0.6):
    """
    상단/하단 15% 영역에서 60% 이상 페이지에 반복 출현하는 텍스트를 식별한다.
    텍스트를 정규화(숫자 → '#')한 뒤 빈도를 집계한다.
    500페이지 문서에서 1,000개 이상의 노이즈 블록을 제거한다.
    """
```

#### 1.3 다단 공간 분리

```python
def split_columns(blocks, page_rect):
    """
    x0 좌표 히스토그램으로 단 경계를 탐지한다.
    페이지 중앙선 이분할 방식보다 견고하며 3단 이상, 비대칭 단폭에도 대응한다.
    좌측 단 전체를 y순 정렬 → 우측 단 y순 정렬 순으로 병합한다.
    """
```

`get_text("dict", sort=True)`의 정렬은 (y, x) 기준이므로 다단 문서에서 좌우 단이 행 단위로 교차되는 지그재그를 유발한다. 공간 분리를 별도로 수행해야 읽기 순서가 복원된다.

#### 1.4 계층 추론 — 다중 신호 가중합

```python
def score_heading_level(block, ctx, profile) -> tuple[str, float]:
    """
    단일 조건 OR 결합은 표지·간지의 대형 텍스트를 장으로 오인시킨다.
    가중합 후 임계값 판정 방식을 사용한다.
    """
    score = {"chapter": 0.0, "section": 0.0, "paragraph": 0.0}

    # 신호 1: 정규식 매칭        가중치 0.50   (신뢰도 최상)
    # 신호 2: 폰트 크기 편차     가중치 0.20   (B트랙에서는 0.05로 하향)
    # 신호 3: 볼드 여부          가중치 0.10
    # 신호 4: 들여쓰기 x0        가중치 0.10   (B트랙에서는 0.25로 상향)
    # 신호 5: 번호 순서 일관성   가중치 0.10   (제2장 다음 제5장이면 감점)

    # 페널티 규칙
    #  - 블록 길이 > 60자           → 제목 가능성 하향
    #  - 첫 3페이지 & 정규식 미매치 → 표지 텍스트로 간주하여 승격 차단
    #  - 표 bbox 내부               → 계층 판정 대상에서 제외

    return max(score, key=score.get), max(score.values())
```

#### 1.5 한국어 번호체계 정규식

```python
HIERARCHY_REGEX = {
    "CHAPTER":      r"^제\s*\d+\s*장",
    "SECTION":      r"^제\s*\d+\s*절",
    "ARTICLE":      r"^제\s*\d+\s*조",
    "NUM_DOT":      r"^\d+\.\s*",           # "1. 총칙", "1.총칙" 모두 매칭
    "CHAR_DOT":     r"^[가-하]\.\s*",        # 가나다 순 목록으로 제한
    "NUM_PAREN_R":  r"^\d+\)\s*",
    "CHAR_PAREN_R": r"^[가-하]\)\s*",
    "NUM_PAREN_B":  r"^\(\d+\)\s*",
    "CHAR_PAREN_B": r"^\([가-하]\)\s*",
    "CIRCLE_NUM":   r"^[①-⑳]\s*",
}
```

- 종단 앵커(`$`)를 사용하지 않는다. 공백 없이 이어지는 `1.총칙` 형태를 놓친다.
- 한글 문자 클래스는 `[가-힣]`이 아닌 `[가-하]`를 사용한다. `[가-힣]`은 종결어미 `다.`를 목록 항목으로 오탐한다.
- 매칭은 첫 단어가 아닌 **블록 텍스트 전체**에 `re.match`로 적용한다.

#### 게이트 G1

- [ ] 정답셋 30p 기준 **장/절 인식 F1 ≥ 0.85** (LLM 미사용, 규칙만)
- [ ] 500p 규칙 파싱 실측 **≤ 5분**
- [ ] `raw_text` 해시 검증 통과 (원문 손실 0건)
- [ ] 머리말/꼬리말 제거율 ≥ 95%, 오제거 0건
- [ ] 표 영역 탐지 재현율 ≥ 90%

F1이 0.85 미만이면 **LLM으로 덮으려 하지 말고 이 단계에서 해결한다.** 규칙 단계 정확도가 낮을수록 LLM 호출 비율이 폭증해 처리 시간 목표가 무너진다.

---

### Phase 2 — 청킹 및 신뢰도 산출 (Week 4)

#### 2.1 계층 인지형 청킹

```python
def hierarchical_chunk(blocks, target=512, hard_max=768) -> Iterator[Chunk]:
    """
    불변 규칙: 청크는 절대 (chapter_id, section_id) 경계를 가로지르지 않는다.
    블록 단위를 그대로 청크로 쓰면 1~3문장짜리 초단문이 되어 검색 품질이 저하된다.
    """
    for (ch, sec), group in groupby(blocks, key=lambda b: (b.chapter_id, b.section_id)):
        buf, tokens = [], 0
        for b in group:
            if b.block_type == "table":
                if buf: yield _flush(buf, ch, sec); buf, tokens = [], 0
                yield _table_chunk(b, ch, sec)          # 표는 항상 독립 청크
                continue
            t = count_tokens(b.clean_text)
            if tokens + t > hard_max and buf:
                yield _flush(buf, ch, sec); buf, tokens = [], 0
            buf.append(b); tokens += t
        if buf:
            yield _flush(buf, ch, sec)
```

**임베딩 대상 텍스트에 계층 경로를 전치한다.** 한국어 행정 문서 검색에서 재현율이 유의하게 개선된다.

```python
chunk.text = f"{chapter_title} > {section_title}\n\n{body_text}"
chunk.body_text = body_text     # 표시용 원문은 별도 보관
```

#### 2.2 계층 신뢰도 점수

```python
def hierarchy_confidence(doc_blocks) -> float:
    r = regex_hit_rate(doc_blocks)          # 넘버링 매칭 블록 비율
    f = font_separation(doc_blocks)         # (제목 폰트 - 본문 폰트) / 표준편차
    s = sequence_consistency(doc_blocks)    # 장/절 번호 연속성
    c = coverage(doc_blocks)                # chapter_id 할당 블록 비율

    return round(0.35*r + 0.25*f + 0.25*s + 0.15*c, 3)
```

문서 단위 점수로 **LLM 개입 예산을 결정**한다.

| 점수 | LLM 호출 상한 | 처리 |
|---|---|---|
| ≥ 0.70 | 5% | 표준 |
| 0.40 ~ 0.70 | 15% | 표준 |
| < 0.40 | — | 사용자 경고 후 수동 검토 모드 |

#### 게이트 G2

- [ ] 평균 청크 크기 300~600토큰
- [ ] 절 경계 침범 청크 **0건**
- [ ] 표 청크 구조(행·열) 보존율 100%
- [ ] 신뢰도 점수와 실제 F1의 상관계수 ≥ 0.7 (정답셋 기준)

---

### Phase 3 — LLM 판정 계층 (Week 5)

#### 3.1 판정 대상 선별

```python
KOREAN_TERMINALS = ("다.", "다", "음.", "음", "함.", "함", "임.", "임",
                    "요.", "까?", ".", "!", "?", ":", ")")
CONTINUATION_START = re.compile(r"^(을|를|이|가|은|는|에|의|와|과|로|으로|하여|및|또는|따라)")

def needs_llm(block, next_block, doc_conf, budget) -> bool:
    if budget.exhausted():
        return False
    if block.block_type in ("table", "header_footer", "noise"):
        return False
    if doc_conf > 0.7 and block.confidence > 0.8:
        return False

    return any([
        # 문장 절단: 종결어미 없이 끝나고 다음 블록이 조사/연결어로 시작
        (not block.raw_text.rstrip().endswith(KOREAN_TERMINALS)
         and next_block and CONTINUATION_START.match(next_block.raw_text)),
        # 페이지 경계를 넘는 문장
        (next_block and block.page != next_block.page
         and not block.raw_text.rstrip().endswith(KOREAN_TERMINALS)),
        # 표 인접 블록
        _adjacent_to_table(block),
        # 계층 미해결
        (block.chapter_id == "" and doc_conf > 0.6),
    ])
```

단순 마침표 종료 검사는 한국어 문서에서 30~50%를 오탐한다. 제목, 목록 항목, 표 캡션, 인용 종료가 모두 마침표 없이 끝나기 때문이다.

**목표: 전체 블록의 8% 이하.** 초과 시 Phase 1로 회귀하여 규칙을 보강한다.

#### 3.2 스키마 강제 판정

```python
def build_schema(known_chapters: list[str], known_sections: list[str]) -> dict:
    return {
        "type": "object",
        "properties": {
            "merge_with_next": {"type": "boolean"},
            "join_separator":  {"type": "string", "enum": ["", " ", "\n"]},
            "chapter_id":      {"type": "string", "enum": known_chapters + [""]},
            "section_id":      {"type": "string", "enum": known_sections + [""]},
            "confidence":      {"type": "string", "enum": ["high", "medium", "low"]},
        },
        "required": ["merge_with_next", "join_separator",
                     "chapter_id", "section_id", "confidence"],
    }
```

프롬프트에는 **대상 블록의 전후 문맥을 함께 전달한다.**

```python
def build_context(blocks, idx, window=1) -> str:
    prev_b = blocks[idx-1].raw_text if idx > 0 else ""
    curr_b = blocks[idx].raw_text
    next_b = blocks[idx+1].raw_text if idx+1 < len(blocks) else ""
    toc = _nearby_toc_entries(blocks[idx])      # 후보 장/절 ID와 제목

    return f"""[문서 계층 후보]
{toc}

[직전 블록] {prev_b}
[대상 블록] {curr_b}
[직후 블록] {next_b}"""
```

문맥 없이 대상 블록만 전달하면 계층 유추가 불가능하며, 모델은 빈 값을 반환하거나 근처 단어를 잘못 선택한다.

#### 3.3 병합 실행 — 원문 기반

```python
def apply_decision(block, next_block, decision) -> Block:
    if decision["merge_with_next"] and next_block:
        # LLM이 반환한 텍스트를 사용하지 않는다. 원문끼리 결합한다.
        merged = block.raw_text + decision["join_separator"] + next_block.raw_text
        block.raw_text = merged
        block.clean_text = merged
        next_block.block_type = "noise"          # 흡수된 블록은 제외 처리

    block.chapter_id = decision["chapter_id"] or block.chapter_id
    block.section_id = decision["section_id"] or block.section_id
    block.source = "llm"
    block.confidence = {"high": 0.9, "medium": 0.6, "low": 0.3}[decision["confidence"]]
    block.llm_decision = decision                # 감사 추적용 원본 보존
    return block
```

#### 3.4 재현성

```python
llm.create_chat_completion(
    messages=[...],
    response_format={"type": "json_object", "schema": schema},
    temperature=0.0,      # 0.1이 아닌 0.0
    top_k=1,
)
```

폐쇄망 감사 요건상 동일 입력에 대해 동일 출력이 재현되어야 한다. `seed` 고정과 함께 적용한다.

#### 게이트 G3

- [ ] LLM 호출 비율 ≤ 8%
- [ ] JSON 파싱 실패율 ≤ 0.5% (초과 시 Gemma 4 QAT Q4_0 교체)
- [ ] thinking 텍스트 혼입 0건
- [ ] 정답셋 기준 **최종 장/절 F1 ≥ 0.90**
- [ ] 문장 경계 복원 정확도 ≥ 0.95
- [ ] **원문 변조 0건** — LLM 경로 블록의 `clean_text`가 원문 조합만으로 구성되는지 자동 검증
- [ ] 동일 문서 2회 처리 결과 완전 일치

---

### Phase 4 — 검토 양식 (Week 6)

#### 4.1 엑셀 컬럼 구성

| 열 | 컬럼 | 너비 | 특성 |
|---|---|---|---|
| A | 블록ID | 12 | 숨김. 피드백 반영 키 |
| B | 페이지 | 8 | 원본 대조용 |
| C | 장 | 18 | |
| D | 절 | 18 | |
| E | 항 | 14 | |
| F | 원문 | 45 | 회색 배경, 읽기 전용. **대조 기준** |
| G | 정제문 | 45 | 원문과 다를 때만 노란색 강조 |
| H | 유형 | 10 | body / heading / table |
| I | 처리경로 | 10 | rule / llm(주황 강조) / manual |
| J | 신뢰도 | 8 | 3색 스케일 조건부 서식 |
| K | 검토결과 | 12 | 드롭다운 |
| L | 비고 | 30 | |

**원문과 정제문을 분리 제시하는 것이 검토 양식의 핵심**이다. 정제 결과만 제시하면 검토자가 승인·반려를 판단할 근거가 없다.

#### 4.2 데이터 유효성 검사

```python
dv = DataValidation(
    type="list",
    formula1='"대기,승인,수정필요,반려,자동승인"',
    allow_blank=True,
)
dv.error = "목록의 값만 선택할 수 있습니다."
dv.errorTitle = "유효하지 않은 입력"
ws.add_data_validation(dv)
dv.add(f'K2:K{max_row}')      # 단일 객체를 범위 매핑
```

단일 DataValidation 객체를 전체 범위에 매핑한다. 셀마다 개별 객체를 생성하면 65,000개 한계를 초과하여 파일이 손상된다.

#### 4.3 자동 승인

```python
def apply_auto_approval(blocks, config):
    for b in blocks:
        if (b.source == "rule"
            and b.confidence >= config.AUTO_APPROVE_THRESHOLD    # 초기값 0.85
            and b.block_type in ("body", "heading")
            and b.clean_text == b.raw_text):
            b.review = "자동승인"
```

- 엑셀에 자동 필터를 적용하여 `검토결과 != 자동승인` 행만 표시
- 별도 시트에 자동승인 블록의 5% 무작위 표본을 추출해 오탐률 검증

#### 4.4 렌더링 성능

10,000행에 `wrap_text`를 적용하면 엑셀 스크롤이 현저히 느려진다. `정제문`이 300자를 초과하면 절단 표시하고 전문은 별도 시트로 분리한다.

#### 게이트 G4

- [ ] 자동 승인 비율 ≥ 60%
- [ ] 자동 승인 표본 검증 **오탐률 ≤ 2%** (초과 시 임계값 상향)
- [ ] 검토자 1명 기준 500p 검토 완료 **≤ 4시간**
- [ ] 엑셀 열기 및 스크롤 반응 정상

---

### Phase 5 — 비동기 처리 및 체크포인트 (Week 7)

#### 5.1 SQLite 영속화

```sql
CREATE TABLE tasks (
    task_id TEXT PRIMARY KEY,
    pdf_path TEXT, doc_id TEXT,
    total_pages INT, done_pages INT DEFAULT 0,
    phase TEXT, status TEXT,
    llm_calls INT DEFAULT 0, llm_budget INT,
    hierarchy_conf REAL,
    started_at TEXT, updated_at TEXT, error TEXT
);

CREATE TABLE blocks (
    task_id TEXT, block_id TEXT PRIMARY KEY, page INT, idx INT,
    raw_text TEXT, clean_text TEXT,
    chapter_id TEXT, section_id TEXT, paragraph_id TEXT,
    block_type TEXT, source TEXT, confidence REAL,
    review TEXT, comment TEXT,
    llm_decision TEXT
);
CREATE INDEX idx_blocks_task_page ON blocks(task_id, page);

CREATE TABLE toc (
    task_id TEXT, node_id TEXT, level TEXT, title TEXT,
    parent_id TEXT, first_page INT,
    PRIMARY KEY (task_id, node_id)
);

CREATE TABLE chunks (
    task_id TEXT, chunk_id TEXT PRIMARY KEY,
    text TEXT, body_text TEXT,
    chapter_id TEXT, section_id TEXT,
    pages TEXT, block_ids TEXT, chunk_type TEXT,
    token_count INT, embedded INT DEFAULT 0
);
```

- **페이지 단위 커밋**으로 중단 시 `done_pages + 1`부터 재개
- 워커 기동 시 `status='running'` 상태의 미완료 작업을 자동 복구
- 임베딩도 `chunks.embedded` 플래그로 재개 가능하게 관리

#### 5.2 워커 구조

```python
task_queue = asyncio.Queue(maxsize=1)      # 단일 GPU — 동시 작업 1건 제한
llm_lock = asyncio.Lock()                  # Llama 인스턴스는 스레드 안전하지 않음

async def worker():
    while True:
        task = await task_queue.get()
        try:
            await run_pipeline(task)
        except Exception as e:
            store.set_error(task["task_id"], str(e))
        finally:
            task_queue.task_done()
```

`llama-cpp` 호출은 동기 블로킹이므로 `asyncio.to_thread`로 오프로딩하되, **`Llama` 인스턴스에는 반드시 단일 워커만 접근**해야 한다.

#### 5.3 진행률

```python
{
    "phase": "refining",                 # parsing | chunking | refining | exporting | embedding
    "pages_done": 312, "pages_total": 500,
    "llm_calls_done": 187, "llm_calls_est": 420,
    "eta_seconds": 1840,                 # 최근 20블록 처리속도 이동평균
    "current_chapter": "제7장 정보보호 관리체계",
    "cancellable": True,
}
```

Tauri 프론트엔드는 `/api/status/{task_id}`를 1초 간격으로 폴링한다. 취소 요청은 플래그로 전달하고 워커가 페이지 경계에서 안전하게 중단한다.

#### 게이트 G5

- [ ] 처리 중 강제 종료 후 재시작 시 정상 재개
- [ ] 500p 처리 전 구간에서 UI 폴링 200ms 내 응답
- [ ] ETA 오차 ±20% 이내
- [ ] 취소 요청 후 5초 내 안전 중단

---

### Phase 6 — 임베딩 및 RAG 적재 (Week 8)

#### 6.1 검토 결과 반영

```python
def ingest_reviewed_excel(excel_path: str, task_id: str):
    df = pd.read_excel(excel_path)

    for row in df.itertuples():
        if row.검토결과 == "수정필요":
            store.update_block(row.블록ID, clean_text=row.정제문, source="manual")
        elif row.검토결과 == "반려":
            store.mark_excluded(row.블록ID)
        # 승인 / 자동승인 → 통과

    blocks = store.get_blocks(task_id, exclude_rejected=True)
    chunks = list(hierarchical_chunk(blocks))
    store.save_chunks(task_id, chunks)
    return chunks
```

#### 6.2 BGE-M3 임베딩

```python
import numpy as np

def embed_chunks(chunks, batch_size=16):
    for i in range(0, len(chunks), batch_size):
        batch = chunks[i:i+batch_size]
        out = embedder.create_embedding([c.text for c in batch])
        vecs = np.array([d["embedding"] for d in out["data"]], dtype=np.float32)

        # 코사인 유사도 사용 → L2 정규화 필수
        vecs /= np.linalg.norm(vecs, axis=1, keepdims=True)

        yield batch, vecs
        store.mark_embedded([c.chunk_id for c in batch])   # 재개 지점 기록
```

- 질의 시에도 동일하게 정규화하고, **질의 접두어는 붙이지 않는다** (BGE-M3는 instruction prefix 불요)
- 배치 크기는 `n_batch` 설정과 VRAM에 맞춰 Phase 0 실측값으로 조정

#### 6.3 하이브리드 인덱스

한국어 법령·행정 문서는 조문 번호, 고유명사 등 정확 일치 검색 요구가 강하다. 밀집 벡터 단독으로는 이를 놓친다.

```python
# 밀집 검색: FAISS IndexFlatIP (정규화 벡터 + 내적 = 코사인)
#            수십만 청크 규모까지 정확 검색 가능. 별도 서버 불필요
index = faiss.IndexFlatIP(1024)
index.add(vecs)

# 희소 검색: SQLite FTS5 (파이썬 표준 라이브러리 내장 — 폐쇄망에 최적)
#            추가 의존성 없이 BM25 랭킹 제공
```

```sql
CREATE VIRTUAL TABLE chunk_fts USING fts5(
    chunk_id UNINDEXED, text, tokenize='unicode61'
);
```

**RRF(Reciprocal Rank Fusion) 융합**

```python
def hybrid_search(query, k=5, rrf_k=60):
    dense = faiss_search(query, k=20)
    sparse = fts5_search(query, k=20)

    scores = defaultdict(float)
    for rank, cid in enumerate(dense):
        scores[cid] += 1.0 / (rrf_k + rank + 1)
    for rank, cid in enumerate(sparse):
        scores[cid] += 1.0 / (rrf_k + rank + 1)

    return sorted(scores, key=scores.get, reverse=True)[:k]
```

#### 6.4 저장 메타데이터

```python
{
    "chunk_id": ..., "doc_id": ..., "source_doc": "정보보호_지침.pdf",
    "chapter": "제3장 데이터 보안", "section": "제1절 암호화 정책",
    "pages": [12, 13],
    "chunk_type": "prose",
    "source_mix": {"rule": 8, "llm": 1, "manual": 0},
    "reviewed": True, "reviewed_at": "2026-09-15",
}
```

`pages`와 `source_mix`는 RAG 응답에서 근거를 제시하고, LLM 개입 구간의 신뢰도를 사용자에게 고지하는 데 사용한다.

#### 6.5 검색 품질 검증

문서 내용 기반 평가 질의 30개를 작성하고 정답 페이지를 명시한다.

| 지표 | 목표 |
|---|---|
| Recall@5 | ≥ 0.85 |
| MRR | ≥ 0.70 |
| 근거 페이지 정확도 | ≥ 0.95 |

밀집 단독 / 희소 단독 / 하이브리드 3가지를 모두 측정하여 융합 효과를 정량 확인한다.

#### 게이트 G6 (최종)

- [ ] 500p 문서 End-to-End **≤ 60분**
- [ ] 검토 공수 ≤ 4시간
- [ ] 장/절 F1 ≥ 0.90, 원문 무결성 100%
- [ ] 10,000청크 임베딩 ≤ 10분
- [ ] Recall@5 ≥ 0.85, 근거 페이지 정확도 ≥ 0.95
- [ ] 하이브리드 검색이 밀집 단독 대비 Recall 개선 확인

---

## 7. 정량 목표 종합

| # | 항목 | 목표 | 게이트 |
|---|---|---|---|
| 1 | 규칙 파싱 시간 (500p) | ≤ 5분 | G1 |
| 2 | 규칙 단독 장/절 F1 | ≥ 0.85 | G1 |
| 3 | 머리말/꼬리말 제거율 | ≥ 95% | G1 |
| 4 | 절 경계 침범 청크 | 0건 | G2 |
| 5 | 평균 청크 크기 | 300~600토큰 | G2 |
| 6 | LLM 호출 비율 | ≤ 8% | G3 |
| 7 | JSON 파싱 실패율 | ≤ 0.5% | G3 |
| 8 | 최종 장/절 F1 | ≥ 0.90 | G3 |
| 9 | 문장 경계 복원 정확도 | ≥ 0.95 | G3 |
| 10 | 원문 무결성 | 100% | G3 |
| 11 | 재현성 (2회 실행 일치) | 100% | G3 |
| 12 | 자동 승인 비율 | ≥ 60% | G4 |
| 13 | 자동 승인 오탐률 | ≤ 2% | G4 |
| 14 | 인간 검토 공수 (500p) | ≤ 4시간 | G4 |
| 15 | 중단 후 재개 성공 | 100% | G5 |
| 16 | E2E 처리 시간 (500p) | ≤ 60분 | G6 |
| 17 | 임베딩 처리량 (10,000청크) | ≤ 10분 | G6 |
| 18 | RAG Recall@5 | ≥ 0.85 | G6 |

---

## 8. 위험 관리

| 위험 | 감지 시점 | 신호 | 대응 |
|---|---|---|---|
| 단일 폰트 문서 비중 높음 | Phase 0 | `heading_font_gap < 1.0` | B트랙 프로파일 적용. 폰트 가중치 0.20→0.05, 들여쓰기 0.10→0.25 |
| 텍스트 레이어 부재 문서 유입 | Phase 0 / 런타임 | `text_ratio < 0.5` | 처리 불가로 판정하고 사용자에게 즉시 반환 |
| LLM 호출 비율 폭증 | Phase 3 | 비율 > 15% | Phase 1 규칙 보강 우선. 예산 상한으로 강제 차단 |
| 3-bit 양자화 품질 저하 | Phase 3 | JSON 실패율 > 2%, 판정 일관성 저하 | Gemma 4 QAT Q4_0 교체 |
| thinking 모드 충돌 | Phase 3 | 응답에 추론 텍스트 혼입 | chat_format / 시스템 프롬프트에서 명시 비활성화 |
| 임베딩 풀링 오설정 | Phase 0 | 반환값이 2차원 배열 | `pooling_type` CLS 명시 지정 |
| 검토 공수 초과 | Phase 4 | 실측 > 6시간 | 자동승인 임계값 0.85→0.75 하향, 표본 비율 재조정 |
| 밀집 검색 정확 일치 누락 | Phase 6 | 조문 번호 질의 Recall 저조 | FTS5 하이브리드 비중 상향, RRF 가중치 조정 |
| Tauri 패키징 용량 과대 | 배포 | 설치본 15GB+ | 모델을 앱 번들에서 분리, 별도 반입 후 경로 지정 |

---

## 9. 배포 계획 (폐쇄망)

Phase 1과 **병행 착수**한다. 실무에서 가장 긴 리드타임을 갖는 구간이다.

- [ ] 오프라인 pip wheel 미러 구축 (`pip download` → 내부 반입)
      주요 의존성: `pymupdf`, `llama-cpp-python`, `pandas`, `openpyxl`, `faiss-cpu`, `numpy`, `fastapi`, `uvicorn`
- [ ] llama-cpp-python GPU 빌드 확보 — 폐쇄망 내 컴파일 vs 사전 빌드 반입 결정
- [ ] 모델 파일 반입 확인
      - `gemma-4-26b-a4b-q3.gguf` (약 13GB)
      - `bge-m3-fp16.gguf` (약 1.2GB)
      - `bge-m3-Q4_K_M.gguf` (예비)
- [ ] Tauri sidecar + PyInstaller 번들 구성
- [ ] **모델을 앱 번들에서 분리**하여 별도 배치 — Tauri의 경량 바이너리 이점 유지 및 앱 재배포 부담 축소
- [ ] Gemma 4 Apache 2.0 라이선스 근거 문서화 (내부 배포 승인용)
- [ ] 산출물(엑셀, SQLite, FAISS 인덱스) 반출 통제 정책 확인

---

## 10. 착수 순서

**Week 1에 아래 3가지를 순서대로 수행한다.**

1. **`scripts/diagnose.py` 작성 및 실제 문서 10건 진단** (반나절)
   → A/B 트랙 확정 및 프로파일 파일 작성. 이후 모든 임계값 결정이 여기에 종속된다.

2. **`scripts/bench.py`로 Gemma 4 · BGE-M3 기준선 실측** (반나절)
   → enum 스키마 강제 포함 판정 지연 p95, 임베딩 처리량. 이 두 수치로 60분 목표의 현실성이 결정된다.

3. **정답셋 30페이지 수작업 구축** (3일)
   → 모든 게이트의 판정 기준. 이것이 없으면 목표 달성 여부를 검증할 방법이 없다.

1번과 2번의 결과에 따라 본 계획서의 임계값과 일정을 조정한 뒤 Phase 1에 착수한다.
