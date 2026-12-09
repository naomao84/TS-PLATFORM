# 서버 안정화(데이터 초기화 이슈) 심층 분석 및 개선 계획

## 1. 원인 분석 (Root Cause Analysis)
현재 다수의 사용자가 NAS(네트워크 공유 폴더) 환경에서 데이터를 사용할 때 간헐적으로 기존 데이터(약 471개)가 초기 데이터(30개)로 덮어씌워지는 현상의 주된 원인은 **프론트엔드의 오프라인 폴백(Offline Fallback) 및 자동 저장 로직의 결함**입니다.

### 1.1. `read_data` 실패 시의 안전장치 부재 (App.tsx)
```typescript
try {
  const response: any = await invoke("read_data", { path: fetchPath });
  parsed = response.data;
} catch (e) {
  // ...에러 로직 처리...
}

if (parsed) {
  applyData(parsed);
} else {
  // DB 파일을 읽지 못하거나 에러가 발생한 경우
  const emptyData = {};
  applyData(emptyData); // 빈 데이터로 초기화 진행!
  lastSavedPayload.current = JSON.stringify(emptyData);
}
```
NAS 환경은 네트워크 지연, 순간적인 끊김, 타 사용자의 저장(`tmp` 파일 덮어쓰기) 등으로 인해 읽기(`read_data`) 작업이 순간적으로 실패할 수 있습니다. 
이때 프론트엔드는 실패를 감지하고 작업을 중단(에러 모달 표시 등)해야 하나, 현재는 `parsed`가 없는 것으로 간주하여 빈 객체 `{}`를 `applyData()` 함수에 넘깁니다.

### 1.2. `applyData`의 불완전한 상태 변이와 초기 데이터 주입
`applyData(emptyData)`가 호출되면, `parsed` 내에 값이 없는 항목들에 대해 **기본 초기 데이터(30개의 boardItems 등)를 강제로 주입**하게 됩니다.
```typescript
if (!parsed.boardItems) parsed.boardItems = []; // 초기 빈 배열, 또는 기본 데이터
if (!parsed.assigneesPool) parsed.assigneesPool = INITIAL_ASSIGNEES;
if (!parsed.tabs) parsed.tabs = DEFAULT_TABS;
```

### 1.3. 무조건적인 `initCompleteData.current = true` 및 자동 저장 트리거
데이터 초기화 후 `initCompleteData.current = true`가 설정되며, 이로 인해 2초 단위의 자동 저장(`useEffect`)이 활성화됩니다.
`applyData`에 의해 초기 데이터가 React State에 반영된 직후 생성되는 `dataPayload`는 `lastSavedPayload.current`(빈 객체 `{}`)와 **내용이 다르므로**, 앱은 즉시 **사용자가 데이터를 지우고 초기화한 것으로 착각**하여 서버(NAS)에 새로운 "초기화된 파일"을 강제로 저장해버립니다.

---

## 2. 개선 방향 및 시나리오 시뮬레이션

| 시나리오 | 기존 앱의 동작 | 개선 후 앱의 동작 | 검토 |
| --- | --- | --- | --- |
| 네트워크 단절로 `read_data` 실패 | 빈 데이터로 초기화 후 2초 뒤 NAS에 초기 파일 덮어쓰기 발생 (데이터 유실) | 읽기 실패 에러 모달 노출 및 데이터 자동 저장 무기한 중단 | ✅ 데이터 유실 완벽 차단 |
| `read_data` 도중 다른 사용자가 저장 중 (파일 Lock) | 빈 데이터 폴백 -> 덮어쓰기 | 읽기 재시도(Retry) 도입 및 실패 시 에러 모달 노출 | ✅ 동시성 충돌 방어 |
| 로컬 스토리지에만 의존하던 기존 폴백 | NAS 환경에서 위험하게 로컬 데이터로 원격 파일을 덮어버림 | 에러 시 로컬 로드 허용 불가, 사용자에게 수동 확인 요청 | ✅ 안정성 확보 |
| `save_data` 충돌 시 (버전 미스매치) | 버전 충돌 무시하고 강제 저장(`expectedVersion: 0`)의 위험성 상존 | 항상 `lastSaveRef.current`의 버전을 사용하여 `save_data` 수행 | ✅ 충돌 검증 강화 |

## 3. 고도화 작업 계획

1. **프론트엔드(`App.tsx`) 에러 핸들링 및 가드 적용**
   - `fetchData` 내부에서 데이터 로드 실패 시 빈 데이터(`{}`)로 덮어씌우는 fallback 로직 제거.
   - 데이터 로드에 실패하면 `initCompleteData.current`를 활성화하지 않고 사용자에게 에러 모달을 노출하여 앱을 차단(`isDbLoadFailed` 상태 추가).
   - 무분별하게 동작하던 2초 타이머 기반 `save_data` 로직에 강력한 가드 추가(`dbLoadSuccess`가 true일 때만 저장 허용).

2. **백엔드(`main.rs`) 읽기 로직 안정성 강화**
   - `read_data`가 일시적인 파일 엑세스 실패 시(OS 파일 락 등) 즉시 에러를 반환하지 않고, 1~2초간 3~5회 재시도(Retry)를 수행하도록 백엔드 로직 보완.
   - `save_data` 시 백업 파일 `.bak`의 생성 성공률을 높이기 위해 Lock 해제 타이밍 정교화.

3. **코드 병합 및 UI 피드백 반영**
   - 사용자 경험을 해치지 않는 선에서 앱 로드 실패 시 재시도 버튼이 포함된 Error UI 적용.
