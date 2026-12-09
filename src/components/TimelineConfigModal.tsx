/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { Calendar, Check } from "lucide-react";
import { Column, TimelineConfig } from "../types";
import { SideDrawer, Button, Select, Input } from "../shared/ui";

export interface TimelineConfigModalProps {
  isOpen?: boolean;
  onClose: () => void;
  currentConfig?: TimelineConfig;
  config?: TimelineConfig;
  setConfig?: React.Dispatch<React.SetStateAction<TimelineConfig>>;
  onSave?: (cfg: TimelineConfig) => void;
  columns: Column[];
}

/**
 * Tier 3 (SideDrawer 전환, Non-Modal 옵션 지원):
 * 배경 타임라인/스프레드시트를 보며 즉시 날짜열·기준일 옵션을 조정할 수 있도록
 * modal={false} 우측 슬라이드 드로어로 전환합니다.
 */
export default function TimelineConfigModal({
  isOpen = true,
  onClose,
  currentConfig,
  config: propConfig,
  setConfig: propSetConfig,
  onSave,
  columns,
}: TimelineConfigModalProps) {
  const initialCfg: TimelineConfig = currentConfig ||
    propConfig || {
      targetColId: "",
      baseColId: "",
      titleColId: "title",
      checkboxColId: "",
      manualStartDate: null,
      manualEndDate: null,
      showBaseDate: true,
      showBackgroundEvents: false,
      diffUnit: "month",
      extraLabelColId: null,
    };

  const [localConfig, setLocalConfig] = useState<TimelineConfig>(initialCfg);

  useEffect(() => {
    if (currentConfig) setLocalConfig(currentConfig);
    else if (propConfig) setLocalConfig(propConfig);
  }, [currentConfig, propConfig]);

  if (!isOpen) return null;

  const activeCfg = propConfig || localConfig;

  const updateConfig = (next: TimelineConfig) => {
    setLocalConfig(next);
    if (propSetConfig) {
      propSetConfig(next);
    }
  };

  const handleConfirm = () => {
    if (onSave) {
      onSave(activeCfg);
    } else {
      onClose();
    }
  };

  const dateColumns = columns.filter(
    (c) => c.type === "date" || c.id === "dueDate"
  );
  const textColumns = columns.filter(
    (c) => c.type === "text" || c.id === "title" || c.id === "id"
  );
  const checkboxColumns = columns.filter((c) => c.type === "checkbox");

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      modal={false}
      width={440}
      title={
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[var(--sys-accent)] shrink-0" />
          <span>타임라인 보기 설정</span>
        </div>
      }
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            취소
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Check className="w-3.5 h-3.5" />}
            onClick={handleConfirm}
          >
            적용 및 닫기
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="type-label text-[var(--sys-fg-secondary)] block">
              표시할 항목 제목 (텍스트 열)
            </label>
            <Select
              value={activeCfg.titleColId}
              onChange={(e) =>
                updateConfig({ ...activeCfg, titleColId: e.target.value })
              }
            >
              {textColumns.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <label className="type-label text-[var(--sys-fg-secondary)] block">
              이벤트 날짜 (날짜 열)
            </label>
            <Select
              value={activeCfg.targetColId}
              onChange={(e) =>
                updateConfig({ ...activeCfg, targetColId: e.target.value })
              }
            >
              {dateColumns.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <label className="type-label text-[var(--sys-fg-secondary)] block">
              기준일 (차이 계산용 날짜 열)
            </label>
            <Select
              value={activeCfg.baseColId}
              onChange={(e) =>
                updateConfig({ ...activeCfg, baseColId: e.target.value })
              }
            >
              <option value="">선택 안함 (차이 계산 끔)</option>
              {dateColumns.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <label className="type-label text-[var(--sys-fg-secondary)] block">
              추가 표시 정보 (선택사항)
            </label>
            <Select
              value={activeCfg.extraLabelColId || ""}
              onChange={(e) =>
                updateConfig({
                  ...activeCfg,
                  extraLabelColId: e.target.value || null,
                })
              }
            >
              <option value="">선택 안함</option>
              {columns.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.label}
                </option>
              ))}
            </Select>
          </div>

          {checkboxColumns.length > 0 && (
            <div className="space-y-1.5">
              <label className="type-label text-[var(--sys-fg-secondary)] block">
                표시 필터 (체크박스 열)
              </label>
              <Select
                value={activeCfg.checkboxColId}
                onChange={(e) =>
                  updateConfig({ ...activeCfg, checkboxColId: e.target.value })
                }
              >
                <option value="">모든 항목 표시</option>
                {checkboxColumns.map((col) => (
                  <option key={col.id} value={col.id}>
                    {col.label} (체크된 항목만)
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>

        <div className="border-t border-[var(--sys-border-default)] pt-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="type-label text-[var(--sys-fg-secondary)] block">
                시작일 수동 지정
              </label>
              <Input
                type="date"
                value={activeCfg.manualStartDate || ""}
                onChange={(e) =>
                  updateConfig({
                    ...activeCfg,
                    manualStartDate: e.target.value || null,
                  })
                }
              />
            </div>
            <div className="space-y-1.5">
              <label className="type-label text-[var(--sys-fg-secondary)] block">
                종료일 수동 지정
              </label>
              <Input
                type="date"
                value={activeCfg.manualEndDate || ""}
                onChange={(e) =>
                  updateConfig({
                    ...activeCfg,
                    manualEndDate: e.target.value || null,
                  })
                }
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="type-label text-[var(--sys-fg-secondary)] block">
              기간 차이 표시 단위
            </label>
            <div className="flex gap-4 pt-1">
              <label className="flex items-center gap-2 cursor-pointer type-body text-[var(--sys-fg-primary)]">
                <input
                  type="radio"
                  name="diffUnit"
                  checked={activeCfg.diffUnit === "month"}
                  onChange={() =>
                    updateConfig({ ...activeCfg, diffUnit: "month" })
                  }
                  className="accent-[var(--sys-accent)]"
                />
                <span>개월 (Months)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer type-body text-[var(--sys-fg-primary)]">
                <input
                  type="radio"
                  name="diffUnit"
                  checked={activeCfg.diffUnit === "year"}
                  onChange={() =>
                    updateConfig({ ...activeCfg, diffUnit: "year" })
                  }
                  className="accent-[var(--sys-accent)]"
                />
                <span>년 (Years)</span>
              </label>
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <label className="flex items-center gap-2 cursor-pointer type-body text-[var(--sys-fg-primary)]">
              <input
                type="checkbox"
                checked={activeCfg.showBaseDate}
                onChange={(e) =>
                  updateConfig({ ...activeCfg, showBaseDate: e.target.checked })
                }
                className="rounded accent-[var(--sys-accent)] w-4 h-4"
              />
              <span>기준일 타임라인에 수직선으로 표시</span>
            </label>

            {activeCfg.checkboxColId && (
              <label className="flex items-center gap-2 cursor-pointer type-body text-[var(--sys-fg-primary)]">
                <input
                  type="checkbox"
                  checked={activeCfg.showBackgroundEvents}
                  onChange={(e) =>
                    updateConfig({
                      ...activeCfg,
                      showBackgroundEvents: e.target.checked,
                    })
                  }
                  className="rounded accent-[var(--sys-accent)] w-4 h-4"
                />
                <span>체크 해제된 항목을 배경에 흐리게 표시</span>
              </label>
            )}
          </div>
        </div>
      </div>
    </SideDrawer>
  );
}
