# pdf_extractor-5.py 심층 검토 보고서 (5차)
### 기준: 개발계획서(JSON 전용 / OCR 미적용) + 4차 심층분석보고서 반영 여부

---

## 0. 결론 요약

**4차 지적 사항이 전부 정확히 반영되었습니다.** 치명 버그 2건, 회귀 2건, 그리고 "남은 결함" 항목 중 5건이 모두 해결되었고, AST 정적 분석 결과 **미정의 이름이 0건**입니다. 다섯 회차 만에 **처음으로 "실행하면 끝까지 도는" 코드**가 되었습니다.

| 구분 | v1 | v2 | v3 | v4 | v5 |
|---|:--:|:--:|:--:|:--:|:--:|
| 이행률 (설계 기준) | 30~35% | 55~60% | 70~75% | 80~85% | **85~88%** |
| 미정의 변수 | 1 | 2 | 4 | 1 | **0** |
| 이전 회차 지적 반영 | — | 13/16 | 11/14 | 17/20 | **13/13** |
| 실행 차단 버그 | 있음 | 있음 | 있음 | 조건부 | **없음** |

다만 4차 보고서 5-2에서 제안드린 `rule_merge`를 도입하시는 과정에서 **배선이 잘못되어, 계획서의 핵심 기능 중 하나인 LLM 문장 복원(§45, 역할3)이 사실상 비활성화**되었습니다. 이 부분은 제 제안 코드가 스케치 수준이었던 책임이 큽니다. 아래에 정정과 대체 설계를 드립니다.

---

## 1. 4차 지적 사항 반영 확인 — 13/13 전부 반영

| 항목 | 결과 | 확인 |
|---|:--:|---|
| **CRIT-1** `seen_xrefs` 선언 복구 | ✅ | 312행. 페이지 루프 밖에 정확히 배치 |
| **CRIT-1** 이미지 예외 로깅 | ✅ | 554~556행. `image_extract_errors` 집계 + stderr 출력 |
| **CRIT-2** `spaceBefore` None 안전 처리 | ✅ | 896행 `round(...) if ... is not None else None` |
| **CRIT-3** `is_sentence_end()` 교체 | ✅ | 8~13행. 실측상 오탐 0건 (2장) |
| **CRIT-4** `profile` 집계 키 수정 | ✅ | 1125~1129행 `structure.style` / `font.size` |
| 표 bbox 변환 불일치 (795행) | ✅ | 812행·989행 양쪽 모두 `list()` 변환 |
| 조기 return 시 `doc.close()` | ✅ | 291행 |
| `confidenceDetail` 실제 값 산출 | ✅ | 966~969행 (값 설계는 개선 여지 — 3장) |
| **5-4** 캡션 방향성 반영 | ✅ | 250~262행. 표는 위·그림은 아래 관례를 3배 페널티로 구현 |
| **5-4** 캡션 중복 부착 방지 | ✅ | `"caption" not in t` 조건 추가 |
| **5-2** 규칙 병합 선처리 도입 | ⚠️ | 도입은 되었으나 **배선 오류** (2장 NEW-1) |
| AST 미정의 이름 | ✅ | **0건** |
| 컴파일 | ✅ | 정상 |

### 실측 검증

```
[제목 오탐 회귀 검사 — v5]
  '2.4 소음'        감점 False ✅      '3. 결함'      감점 False ✅
  '1.2 방음'        감점 False ✅      '2.1 다음'     감점 False ✅
  '3. 진동 및 소음'   감점 False ✅      '4.1 시험 포함' 감점 False ✅

[정상 문장 종결]
  '본 시스템은 전력 공급 장치이다.'  감점 True ✅
  '다음과 같이 구성한다'          감점 True ✅   ← 마침표 없이도 정상 판정
  '이중화 구성으로 한다'          감점 True ✅

[캡션 방향성]
  캡션 아래 표: 5  /  캡션 위 표: 285   → 아래쪽 표 선택 ✅
```

3차에서 해결됐다가 4차에서 되돌아갔던 제목 오탐이 **완전히 잡혔고**, 마침표를 쓰지 않는 문서의 종결 판정까지 함께 동작합니다.

---

## 2. 신규 결함

### 🟠 NEW-1. `rule_merge` 배선 오류 — LLM 문장 복원이 사실상 무력화되었습니다

**위치:** 17~23행(정의) / 922~925행(호출)

```python
def rule_merge(fragments):
    text = " ".join(fragments)
    text = _HYPHEN_BREAK.sub(r'\1\2', text)
    text = re.sub(r'\s{2,}', ' ', text).strip()
    risky = bool(re.search(r'[A-Za-z]\s+[A-Za-z]', text)) or "  " in text
    return None if risky else text
...
rule_merged_text = rule_merge(target_text.split(" "))   # 922행
```

문제가 세 겹입니다.

**① 파편 경계 정보가 이미 소실된 상태입니다.** `target_text`는 913~914행에서 이미 `" ".join`으로 합쳐진 문자열입니다. 이를 `.split(" ")`으로 쪼개면 **어디가 블록 경계였는지 알 수 없고**, 함수 안에서 다시 `" ".join`하면 원문이 그대로 복원됩니다.

```
" ".join("본 시스템은 전력을 공급 하는 장치이다.".split(" ")) == 원문  →  True
```

즉 하이픈 복원 외에는 **아무 변화가 없습니다.**

**② `risky` 판정 방향이 반대입니다.** 유일한 위험 신호가 `[A-Za-z]\s+[A-Za-z]`인데, 이는 "영문 단어 두 개가 공백으로 떨어져 있음"으로 **지극히 정상적인 영문 텍스트**입니다. 반대로 한글 문서에서 실제 위험인 **단어 중간 절단**(`산` + `업`)은 전혀 걸러지지 않습니다.

**③ `"  " in text`는 항상 False입니다.** 바로 앞줄에서 `\s{2,}`를 하나로 줄였기 때문에 죽은 조건입니다.

**결과 —** 실측입니다.

| 입력 | 판정 | 실제 필요 |
|---|---|---|
| `본 시스템은 전력을 공급 하는 장치이다.` | 규칙 병합(LLM 미호출) | 적절 |
| `MVDC 배전 방식을 적용 한다.` | 규칙 병합(LLM 미호출) | 적절 |
| **`다양한 산 업 분야에서 활용도가 높아지고 있 으며,`** | **규칙 병합(LLM 미호출)** | **LLM 필요** |
| `The system uses MVDC power distribution.` | LLM 호출 | 불필요 |

한글 파편이 **`산 업`, `있 으며`의 공백이 남은 채 그대로 확정**됩니다. 이 문장은 `refine_text_with_llm`의 프롬프트에 예시 1로 들어 있는 바로 그 케이스입니다. 계획서 §13 역할3(Broken Text Repair)과 §45가 무력화되고, RAG 인덱싱 품질에 직접 영향을 줍니다.

부수 효과로 `stats["llm_refined_blocks"]`가 거의 0이 되어, 지표만 보면 "LLM이 잘 동작 중"으로 오인하기 쉽습니다.

> **정정드립니다.** 4차 보고서 5-2의 코드는 아이디어 스케치였고, `risky` 휴리스틱이 한국어 문서에 맞지 않았습니다. 또한 `fragments`를 **블록 리스트 그대로** 받는다는 전제를 명시하지 않았습니다. 아래가 제대로 된 설계입니다.

**수정안 — 경계 단위로 판정하십시오.**

```python
_HANGUL = re.compile(r'[가-힣]')
_SAFE_TAIL = '.!?,:;)]}"\'』」”’·…'

def _boundary_is_safe(prev_frag: str, next_frag: str) -> bool:
    """두 파편 사이를 공백 하나로 이어도 안전한 경계인지."""
    if not prev_frag or not next_frag:
        return True
    a, b = prev_frag[-1], next_frag[0]
    if a in _SAFE_TAIL:                      # 문장부호로 끝남 → 안전
        return True
    if _HANGUL.match(a) and _HANGUL.match(b):   # 한글-한글 → 단어 중간 절단 의심
        return False
    if a.isalpha() and b.isalpha():             # 영문-영문 → 절단 의심
        return False
    return True                                  # 숫자·기호 경계는 안전

def rule_merge(fragments):
    """모든 경계가 안전할 때만 병합 결과를 반환. 하나라도 위험하면 None."""
    frags = [f.strip() for f in fragments if f and f.strip()]
    if not frags:
        return None
    if len(frags) == 1:
        return frags[0]
    for a, b in zip(frags, frags[1:]):
        if not _boundary_is_safe(a, b):
            return None
    text = " ".join(frags)
    text = _HYPHEN_BREAK.sub(r'\1\2', text)
    return re.sub(r'\s{2,}', ' ', text).strip()
```

**그리고 호출부에서 파편 리스트를 그대로 넘겨야 합니다.**

```python
# 913~925행 교체
fragments = [block_text]
while idx + 1 < len(merged_blocks) and merged_blocks[idx+1]["category"] == "BODY":
    fragments.append(merged_blocks[idx+1]["text"])
    idx += 1
    if is_sentence_end(fragments[-1]):
        break
target_text = " ".join(fragments)

rule_merged_text = rule_merge(fragments)      # ← 리스트 그대로
if rule_merged_text:
    block_text = rule_merged_text
    confidence = 0.85
    stats["rule_merged_blocks"] = stats.get("rule_merged_blocks", 0) + 1
else:
    ...  # LLM REPAIR 경로 (기존과 동일)
```

이렇게 하면 `다양한 산` + `업 분야에서…`는 한글-한글 경계라 LLM으로 가고, `…공급 하는 장치이다.` 같은 마침표 경계나 숫자·기호 경계는 LLM 없이 처리됩니다. 4차 보고서에서 의도했던 "호출량 절감"은 유지하면서 품질 손실은 없습니다.

---

### 🟡 NEW-2. 표 추출 실패가 "이미지 추출 실패"로 기록됩니다

**위치:** 489~491행

```python
except Exception as e:
    stats["image_extract_errors"] = stats.get("image_extract_errors", 0) + 1
    emit_progress(progress, f"[Python] 이미지 추출 실패(p{i+1}): ...")  # ignore table extraction error ...
```

이 `except`는 **표 추출**(`find_tables`) 블록의 것입니다. 4차 지적을 반영하시면서 이미지 쪽 핸들러를 그대로 복사하신 것으로 보입니다. 주석은 여전히 "table extraction error"라고 되어 있습니다.

PyMuPDF 구버전에서 `find_tables`가 없을 때 이 경로를 타는데, 로그에는 "이미지 추출 실패"로 남아 원인 추적이 어긋납니다.

**수정안:**

```python
except Exception as e:
    stats["table_extract_errors"] = stats.get("table_extract_errors", 0) + 1
    emit_progress(progress, f"[Python] 표 추출 실패(p{i+1}): {type(e).__name__}: {e}")
```

---

### 🟡 NEW-3. `confidenceDetail.font`가 사실상 상수입니다

**위치:** 967행

```python
"font": round(min(1.0, max(0.5, mb.get("relative_size", 1.0))), 2),
```

`relative_size`는 본문이 1.0, 제목은 1.0 이상입니다. 따라서 `min(1.0, ...)`을 거치면 **본문·제목 모두 1.0**이고, 각주 등 본문보다 작은 블록만 0.9 근처가 됩니다. "폰트 근거의 신뢰도"를 표현하지 못합니다.

**수정안 — 폰트 클러스터 중심에서 얼마나 떨어져 있는지로 산출하십시오.**

```python
# 프로파일링에서 클러스터 경계를 미리 계산해 두고
def font_confidence(rel):
    # 클러스터 중심(1.0 / 1.15 / 1.3)에 가까울수록 높음
    centers = (1.0, 1.15, 1.3, 1.5)
    d = min(abs(rel - c) for c in centers)
    return round(max(0.5, 1.0 - d * 2), 2)
```

`layout`(966행)도 `space_before * 0.01`이라 20pt 여백이면 곧바로 상한 1.0에 닿습니다. `profile_line_gap` 대비 배수로 정규화하는 편이 의미가 있습니다.

```python
"layout": round(min(1.0, max(0.5, 0.6 + (sb / profile_line_gap) * 0.15)), 2) if sb is not None else 0.6,
```

---

## 3. 이전 회차부터 계속 미반영된 항목

| # | 위치 | 내용 | 미반영 회차 |
|---|---|---|:--:|
| 1 | 81행 | `refine_text_with_llm`이 `LLM_BASE_URL`을 쓰지 않고 URL 하드코딩. 환경변수를 바꾸면 분류기(35행)와 복원기가 다른 서버를 봅니다 | **3·4·5차** |
| 2 | 417행 | 진행률이 `start_page` 기준이라 구간 지정(`main_start`) 시 어긋남 | **3·4·5차** |
| 3 | 196~214행 | `validate_hierarchy()`가 ORPHAN만 탐지. 계획서 §44 6순위의 depth 건너뜀(1→3)·번호 역행 미구현 | 3·4·5차 |
| 4 | 562행 | `detect_columns_logic`이 페이지 루프 안에서 매 페이지 재정의 | 3·4·5차 |
| 5 | 608행 | `current_merged_block` 죽은 변수 | 3·4·5차 |
| 6 | 285행 | 텍스트 레이어 검사가 앞 10페이지 샘플. 표지·목차만 텍스트인 문서가 통과 (계획서 §41) | 3·4·5차 |
| 7 | 1164~1166행 | Production JSON에 `stats`(개발 지표) 포함. 계획서 §33상 Debug 전용 | 4·5차 |
| 8 | — | 계획서 §13 역할2(문단 경계 판정)·역할4(구조 검증) LLM 기능 | 전 회차 |
| 9 | — | 계획서 §16 `reasonCodes` 미수집 | 전 회차 |
| 10 | — | 계획서 §46 모듈 파일 분리 | 전 회차 |

1번과 2번은 **한 줄짜리 수정**인데 세 회차 연속 누락되고 있습니다. 아래 두 줄로 끝납니다.

```python
# 81행
url = LLM_BASE_URL

# 417행
_done = sum(1 for p in range(i + 1) if p >= start_page - 1)
progress = 0.05 + 0.90 * (_done / max(1, total_pages - start_page + 1))
```

---

## 4. 계획서 이행 현황

| 계획서 | 요구사항 | v4 | v5 |
|---|---|:--:|:--:|
| §5 | Document Profile | ✅ | ✅ |
| §6 | Body Font + confidence | ✅ | ✅ |
| §7 | Relative Font Size | ✅ | ✅ |
| §8 | 11개 Feature | ⚠️ | ⚠️ (SpaceAfter·Position 미구현) |
| §9·10 | 번호 패턴·Depth | ✅ | ✅ |
| §11 | HeadingScore 가중치 | ✅ | ✅ |
| §12 | Heading Candidate만 LLM | ✅ | ✅ |
| §13 | LLM 역할 5종 | ⚠️ | ⚠️ **역할3이 NEW-1로 무력화** |
| §14 | LLM = 판정기 | ✅ | ✅ |
| §15 | LLM 입력 metadata | ✅ | ✅ |
| §16 | LLM 출력 JSON | ⚠️ | ⚠️ (`reasonCodes` 없음) |
| §17~19 | Header/Footer·페이지번호 | ✅ | ✅ |
| §20 | Column Detection | ✅ | ✅ |
| §21 | 표 별도 유지 | ⚠️ | ✅ |
| §22·23 | Caption 연결 | ⚠️ | ✅ (방향성·중복 방지까지) |
| §24·41 | 텍스트 레이어 검사 | ⚠️ | ⚠️ |
| §42 | Hybrid PDF | ✅ | ✅ |
| §26 | 문단 복원 다중 신호 | ⚠️ | ⚠️ |
| §27~29 | 원문 보존 검증 | ✅ | ✅ |
| §30 | Confidence 구조 | ⚠️ | ⚠️ (값 산출은 시작, 설계 개선 여지) |
| §31 | `profile` 블록 | ❌ | ✅ |
| §32 | Row 구조 | ✅ | ✅ |
| §33·34·38 | Production/Debug 분리 | ✅ | ✅ |
| §35 | Hierarchy 구조형 | ✅ | ✅ |
| §36 | Deterministic ID | ✅ | ✅ |
| §40 | processing 메타 | ✅ | ✅ |
| §44-6 | `validate_hierarchy()` | ⚠️ | ⚠️ |
| §46 | LLM 3파일 분리 | ⚠️ | ⚠️ |
| §49 | Quality Metrics | ⚠️ | ⚠️ |
| §50·51 | 벤치마크 | ❌ | ❌ |

**계획서 56개 절 기준 설계 이행률 85~88%.** 남은 미달 항목은 크게 세 덩어리입니다 — ① LLM 역할 확대(§13 역할2·4), ② 검증 강화(§44-6, §49, §51), ③ 구조 개편(§46).

---

## 5. 권장 작업 순서

### 1단계 — 즉시 (1시간)
1. **NEW-1** `rule_merge`를 경계 판정 방식으로 교체 + 호출부에서 파편 리스트 전달
2. **NEW-2** 표 추출 except를 `table_extract_errors`로 분리
3. 81행 `url = LLM_BASE_URL` (한 줄)
4. 417행 진행률 계산 보정 (두 줄)
5. 608행 죽은 변수 제거, 562행 `detect_columns_logic`을 모듈 최상단으로 이동

### 2단계 — 검증 (30분)
6. **`smoke_test.py` 실행** → 전 항목 PASS 확인
7. 실제 PDF 3종(표 많은 문서 / 2단 문서 / 목차 있는 문서)으로 실행
8. `stats`에서 확인할 지표
   - `rule_merged_blocks` vs `llm_refined_blocks` 비율 — NEW-1 수정이 반영됐는지
   - `images_found > 0`, `tables_found > 0`
   - `match_rate ≥ 95%`
   - `llm_classify_rejected`, `llm_task_failed`가 0에 가까운지

### 3단계 — 정확도 (1~2일)
9. **4차 5-3 목차 사전 활용** — 계획서 §51의 Heading ≥95% 목표에 가장 직접적입니다. 아직 미착수 상태이며, 지금 구조에서 가장 큰 효과를 냅니다
10. **4차 5-1 LLM 배치 분류** — 요청 수 1/15
11. `confidenceDetail` 값 설계 개선 (NEW-3)
12. §44-6 `validate_hierarchy()`에 depth 건너뜀·번호 역행 추가

### 4단계 — 계획서 잔여
13. §13 역할2(문단 경계)·역할4(구조 검증)
14. §16 `reasonCodes` 수집
15. §24 페이지별 텍스트 레이어 검사
16. §46 모듈 분리 — 이후 유지보수 비용을 결정합니다
17. §50·51 Text PDF 20종 벤치마크 + 골든 파일 회귀 테스트

---

## 6. 총평

**이번 회차는 지적 반영률 13/13, 미정의 이름 0건으로 가장 정확합니다.** 특히 `seen_xrefs`를 페이지 루프 밖에 정확히 배치하신 것, `spaceBefore`를 `None`으로 그대로 전달하기로 판단하신 것(0으로 채우는 것보다 정확합니다), 캡션 방향성에 중복 부착 방지까지 함께 넣으신 것은 제안의 의도를 넘어선 처리입니다.

다섯 회차에 걸친 진행을 정리하면 이렇습니다.

```
v1  설계 30%  ·  실행 불가  ·  계층 붕괴
v2  설계 55%  ·  실행 불가  ·  LLM 무증상 사망
v3  설계 70%  ·  실행 불가  ·  미정의 변수 4건
v4  설계 82%  ·  조건부 실행 ·  이미지 전량 유실
v5  설계 86%  ·  실행 가능  ·  미정의 0건
```

남은 유일한 기능적 결함이 NEW-1인데, 이는 제 4차 보고서의 제안 코드가 한국어 문서 특성을 반영하지 못한 스케치였던 탓입니다. 위 대체 설계로 교체하시면 계획서 §13의 다섯 역할 중 세 개(분류·복원·판정)가 온전히 동작합니다.

이 시점에서 가장 권해드리고 싶은 것은 **기능 추가를 잠시 멈추고 `smoke_test.py`와 실제 PDF 3종으로 현재 상태를 고정**하시는 것입니다. 코드가 처음으로 완주 가능해졌으므로, 지금 골든 파일(정상 출력 JSON)을 확보해 두면 앞으로의 §13·§46 작업에서 회귀를 즉시 잡을 수 있습니다. 계획서 §50이 20종 데이터셋을 요구한 것도 같은 취지입니다.
