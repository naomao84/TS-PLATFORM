import React from 'react';
import { Layers } from 'lucide-react';

export const AnalysisProfileView = ({ profile, aiCount }: { profile: any, aiCount?: number }) => {
  if (!profile) return null;

  const bodyFont = Number(profile.bodyFontSize || profile.body_font) || 10;
  const lineGap = Number(profile.lineGap || profile.line_gap) || 12;
  const x0Val = Number(profile.x0) || 0;
  const bodyConf = Number(profile.bodyFontConfidence || profile.body_conf) || 0;
  const safeAiCount = typeof aiCount === 'number' ? aiCount : 0;

  return (
    <div className="bg-brand-surface border-2 border-brand-primary/20 shadow-md rounded-xl p-6 mt-6 animate-fade-in">
      <h3 className="text-base font-bold text-brand-on-surface mb-4 flex items-center gap-2">
        <Layers className="w-5 h-5 text-brand-primary" /> 추가 분석 정보 결과
      </h3>
      
      <div className="space-y-4">
        {/* 1. 기본 프로필 및 임계값 */}
        <div className="border-b border-brand-outline-variant pb-4">
          <div className="flex flex-col gap-3 mb-3">
            <h4 className="text-sm font-semibold text-brand-on-surface-variant">문서 프로파일 및 임계값 설정</h4>
            <div className="bg-brand-surface-high p-3 rounded-md text-xs text-brand-on-surface-variant border border-brand-outline leading-relaxed">
              <strong className="text-brand-primary">💡 샘플링 분석의 이점:</strong> 전체 문서 스캔 전, 지정된 샘플 페이지(주로 서론이나 본문 초반)를 분석하여 해당 문서 고유의 표준 폰트 크기, 행간, 여백 규칙 등을 학습합니다. 이를 바탕으로 본문과 제목을 구분하는 동적 임계값을 자동 설정하여, 문서 형식에 구애받지 않고 <strong>훨씬 더 정확하고 일관된 데이터 추출</strong>을 가능하게 합니다.
            </div>
          </div>
          <ul className="text-sm space-y-2 text-brand-on-surface">
            <li>• <strong>프로파일 샘플링 범위:</strong> {profile.sampleRange || '전체'}</li>
            <li>• <strong>표준 폰트 (본문):</strong> {bodyFont}pt <span className="text-brand-on-surface-variant">({Math.round(bodyConf * 100)}% 비중)</span></li>
            <li>• <strong>기준 들여쓰기 (X0):</strong> {x0Val}pt</li>
            <li>• <strong>행간 기준 (여백 행 높이):</strong> {lineGap}pt</li>
          </ul>
        </div>

        {/* 2. 장/절/항 평균 폰트 */}
        <div className="border-b border-brand-outline-variant pb-4">
          <h4 className="text-sm font-semibold text-brand-on-surface-variant mb-2">추출된 장/절/항 평균 폰트 크기</h4>
          <ul className="text-sm space-y-2 text-brand-on-surface">
            <li>• <strong>장 (Chapter):</strong> {profile.avgChapterFont || `${(bodyFont * 1.4).toFixed(1)}`}pt</li>
            <li>• <strong>절 (Section):</strong> {profile.avgSectionFont || `${(bodyFont * 1.2).toFixed(1)}`}pt</li>
            <li>• <strong>항 (Subsection):</strong> {profile.avgSubsectionFont || `${(bodyFont * 1.1).toFixed(1)}`}pt</li>
          </ul>
        </div>

        {/* 3. 파이썬 로직 전수조사 임계값 */}
        <div className="border-b border-brand-outline-variant pb-4">
          <h4 className="text-sm font-semibold text-brand-on-surface-variant mb-2">파이썬 분석 구분을 위한 주요 임계값 규칙</h4>
          <ul className="text-sm space-y-2 text-brand-on-surface">
            <li>• <strong>대분류 (큰 폰트):</strong> 본문 폰트 대비 1.3배 이상 (파이썬: {(bodyFont * 1.3).toFixed(1)}pt 이상 <span className="text-brand-primary"> {'>>'} 스마트 보정: {profile.aiAdjustedH1 ? profile.aiAdjustedH1.toFixed(1) + 'pt 이상' : '-'}</span>)</li>
            <li>• <strong>중분류 (약간 큰 폰트):</strong> 본문 폰트 대비 1.15배 이상 (파이썬: {(bodyFont * 1.15).toFixed(1)}pt 이상 <span className="text-brand-primary"> {'>>'} 스마트 보정: {profile.aiAdjustedH2 ? profile.aiAdjustedH2.toFixed(1) + 'pt 이상' : '-'}</span>)</li>
            <li>• <strong>소분류 (캡션 등 작은 폰트):</strong> 본문 폰트 초과 (파이썬: {(bodyFont * 1.0).toFixed(1)}pt 초과 <span className="text-brand-primary"> {'>>'} 스마트 보정: {profile.aiAdjustedCaption ? profile.aiAdjustedCaption.toFixed(1) + 'pt 이하' : '-'}</span>)</li>
            <li>• <strong>문단 분리 상단 여백:</strong> 기준 행간의 1.5배 초과 ({(lineGap * 1.5).toFixed(1)}pt 초과)</li>
            <li>• <strong>내어쓰기/들여쓰기:</strong> 본문 X0 기준 -2pt 미만 (내어쓰기), 페이지 폭 5% 초과 (깊은 들여쓰기)</li>
          </ul>
        </div>

        {/* 4. AI 분석 건수 */}
        <div>
          <h4 className="text-sm font-semibold text-brand-on-surface-variant mb-2">AI 보완 처리</h4>
          <ul className="text-sm space-y-2 text-brand-on-surface">
            <li>• <strong>AI 분석 대상 건수:</strong> <span className="font-bold text-brand-primary">{safeAiCount.toLocaleString()}건</span> <span className="text-brand-on-surface-variant">(파이썬 분석 후 모호한 블록으로 식별되어 AI로 전달된 건수)</span></li>
          </ul>
        </div>
      </div>
    </div>
  );
};
