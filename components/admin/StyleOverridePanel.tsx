'use client';

import type { StyleOverrides } from '@/components/magazine/templates/shared';

interface Props {
  value: StyleOverrides;
  onChange: (next: StyleOverrides) => void;
  accentColor?: string;
}

const BG_OPTIONS: { value: string | null; label: string; swatch: string }[] = [
  { value: null,      label: 'Default', swatch: 'transparent' },
  { value: '#FDFCFA', label: 'Page',    swatch: '#FDFCFA' },
  { value: '#FAF8F5', label: 'Cream',   swatch: '#FAF8F5' },
  { value: '#F5F0EB', label: 'Warm',    swatch: '#F5F0EB' },
  { value: '#EDE9E3', label: 'Border',  swatch: '#EDE9E3' },
];

export default function StyleOverridePanel({ value, onChange, accentColor = '#3E5F4A' }: Props) {
  const patch = (p: Partial<StyleOverrides>) => {
    const next = { ...value, ...p };
    // undefined 값을 제거하여 JSON을 깨끗하게 유지
    (Object.keys(next) as (keyof StyleOverrides)[]).forEach((k) => {
      if (next[k] === undefined) delete next[k];
    });
    onChange(next);
  };
  const reset = () => onChange({});

  const hasOverrides = Object.keys(value).length > 0;
  const extras = !!(value.bgColor || value.textAlign || value.dropCap || value.divider);

  return (
    <div className="sop-root">
      <div className="sop-body">
          <p className="sop-head"><span>글자와 간격</span>{hasOverrides && <button type="button" onClick={reset} className="sop-reset">모두 처음 값으로</button>}</p>
          <Slider
            label="제목 크기"
            min={24} max={48} step={1} unit="px"
            value={value.titleSize ?? 32}
            defaultActive={value.titleSize !== undefined}
            onChange={(v) => patch({ titleSize: v })}
            onClear={() => patch({ titleSize: undefined })}
            accentColor={accentColor}
          />
          <Slider
            label="본문 크기"
            min={8} max={14} step={0.5} unit="px"
            value={value.bodySize ?? 11}
            defaultActive={value.bodySize !== undefined}
            onChange={(v) => patch({ bodySize: v })}
            onClear={() => patch({ bodySize: undefined })}
            accentColor={accentColor}
          />
          <Slider
            label="줄 간격"
            min={130} max={180} step={5} unit="%"
            value={value.lineHeight ?? 155}
            defaultActive={value.lineHeight !== undefined}
            onChange={(v) => patch({ lineHeight: v })}
            onClear={() => patch({ lineHeight: undefined })}
            accentColor={accentColor}
          />

        <details className="sop-more">
          <summary>배경색 · 정렬 · 첫 글자 · 구분선 <span>{extras ? '바꿈' : '처음 값'}</span></summary>
          <FieldRow label="배경색">
            <div className="sop-bg-row">
              {BG_OPTIONS.map((opt) => {
                const selected = (value.bgColor ?? null) === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    className="sop-bg-btn"
                    onClick={() => patch({ bgColor: opt.value ?? undefined })}
                    style={{
                      borderColor: selected ? accentColor : '#E5E7EB',
                      borderWidth: selected ? 2 : 1,
                    }}
                    title={opt.label}
                    aria-label={`배경 ${opt.label}`}
                    aria-pressed={selected}
                  >
                    <span
                      className="sop-bg-swatch"
                      style={{
                        background: opt.swatch,
                        backgroundImage: opt.value ? undefined : 'linear-gradient(45deg, #F1F5F9 25%, transparent 25%, transparent 75%, #F1F5F9 75%), linear-gradient(45deg, #F1F5F9 25%, transparent 25%, transparent 75%, #F1F5F9 75%)',
                        backgroundSize: opt.value ? undefined : '6px 6px',
                        backgroundPosition: opt.value ? undefined : '0 0, 3px 3px',
                      }}
                    />
                  </button>
                );
              })}
            </div>
          </FieldRow>

          <FieldRow label="정렬">
            <div className="sop-align-row">
              {(['left', 'center'] as const).map((a) => {
                const selected = (value.textAlign ?? 'left') === a;
                return (
                  <button
                    key={a}
                    type="button"
                    className="sop-align-btn"
                    onClick={() => patch({ textAlign: a === 'left' ? undefined : a })}
                    style={{
                      background: selected ? accentColor : '#F5F0EB',
                      color: selected ? '#FDFCFA' : '#1A1A1A',
                    }}
                  >
                    {a === 'left' ? '왼쪽' : '가운데'}
                  </button>
                );
              })}
            </div>
          </FieldRow>

          <Toggle
            label="첫 글자 크게"
            value={value.dropCap ?? false}
            onChange={(v) => patch({ dropCap: v ? true : undefined })}
            accentColor={accentColor}
          />
          {value.dropCap && (
            <Slider
              label="첫 글자 줄 수"
              min={3} max={5} step={1} unit="줄"
              value={value.dropCapLines ?? 3}
              defaultActive={value.dropCapLines !== undefined}
              onChange={(v) => patch({ dropCapLines: v })}
              onClear={() => patch({ dropCapLines: undefined })}
              accentColor={accentColor}
            />
          )}

          <Toggle
            label="구분선"
            value={value.divider ?? false}
            onChange={(v) => patch({ divider: v ? true : undefined })}
            accentColor={accentColor}
          />
          {value.divider && (
            <FieldRow label="굵기">
              <div className="sop-weight-row">
                {[0.5, 1].map((w) => {
                  const selected = (value.dividerWeight ?? 0.5) === w;
                  return (
                    <button
                      key={w}
                      type="button"
                      className="sop-weight-btn"
                      onClick={() => patch({ dividerWeight: w === 0.5 ? undefined : w })}
                      style={{
                        background: selected ? accentColor : '#F5F0EB',
                        color: selected ? '#FDFCFA' : '#1A1A1A',
                      }}
                    >
                      {w}px
                    </button>
                  );
                })}
              </div>
            </FieldRow>
          )}

        </details>
      </div>

      <style dangerouslySetInnerHTML={{ __html: SOP_CSS }} />
    </div>
  );
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="sop-row">
      <label className="sop-label">{label}</label>
      <div className="sop-row-body">{children}</div>
    </div>
  );
}

function Slider({
  label, min, max, step, unit, value, defaultActive, onChange, onClear, accentColor,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  value: number;
  defaultActive: boolean;
  onChange: (v: number) => void;
  onClear: () => void;
  accentColor: string;
}) {
  return (
    <div className="sop-row">
      <label className="sop-label">
        {label}
        <span className="sop-value" style={{ color: defaultActive ? accentColor : '#666C77' }}>
          {value}
          {unit}
          {defaultActive && (
            <button type="button" className="sop-clear" onClick={onClear} aria-label="기본값으로" title="기본값으로">
              ×
            </button>
          )}
        </span>
      </label>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        aria-label={label}
        className="sop-range"
        style={{ accentColor }}
      />
    </div>
  );
}

function Toggle({ label, value, onChange, accentColor }: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  accentColor: string;
}) {
  return (
    <div className="sop-row">
      <label className="sop-label">{label}</label>
      <button
        type="button"
        className="sop-toggle-switch"
        onClick={() => onChange(!value)}
        style={{
          background: value ? accentColor : '#E5E7EB',
        }}
        aria-pressed={value}
        aria-label={label}
      >
        <span
          className="sop-toggle-thumb"
          style={{ transform: value ? 'translateX(18px)' : 'translateX(2px)' }}
        />
      </button>
    </div>
  );
}

const SOP_CSS = `
.sop-root { font-size: 13px; color: #1A1A1A; }
.sop-body { display: flex; flex-direction: column; border-top: 1px solid #F3EEE8; }
.sop-body > .sop-row, .sop-head { padding-inline: 20px; }
.sop-head { display: flex; justify-content: space-between; margin: 0; padding-block: 12px 4px; color: #666C77; }
.sop-row { display: grid; grid-template-columns: 132px minmax(0, 1fr); align-items: center; gap: 12px; min-height: 36px; }
.sop-label { display: flex; justify-content: space-between; gap: 8px; }
.sop-value { display: inline-flex; align-items: center; gap: 4px; }
.sop-clear { width: 24px; height: 24px; padding: 0; border: 0; border-radius: 6px; background: none; color: #666C77; }
.sop-range { width: 100%; height: 24px; cursor: pointer; }
.sop-more { margin-top: 8px; border-top: 1px solid #F3EEE8; }
.sop-more > summary { display: flex; justify-content: space-between; padding: 12px 20px; cursor: pointer; font-size: 14px; font-weight: 600; }
.sop-more > summary span { font-size: 13px; font-weight: 400; color: #666C77; }
.sop-more > .sop-row { padding-inline: 20px; }
.sop-more[open] { padding-bottom: 12px; }
.sop-row-body, .sop-bg-row, .sop-align-row, .sop-weight-row { display: flex; gap: 8px; flex-wrap: wrap; }
.sop-bg-btn { width: 32px; height: 32px; padding: 2px; border: 1px solid #E9E3DB; border-radius: 50%; background: #fff; }
.sop-bg-swatch { display: block; width: 100%; height: 100%; border-radius: 50%; border: 1px solid rgba(0,0,0,0.05); }
.sop-align-btn, .sop-weight-btn { min-height: 32px; padding: 0 14px; border: 0; border-radius: 6px; }
.sop-toggle-switch { position: relative; width: 40px; height: 22px; padding: 0; border: 0; border-radius: 11px; }
.sop-toggle-thumb { position: absolute; top: 2px; left: 0; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: transform 0.2s ease; }
.sop-reset { padding: 0; border: 0; background: none; color: #3E5F4A; font-weight: 600 !important; text-decoration: underline; text-underline-offset: 3px; }
@media (max-width: 767px) {
  .sop-row { min-height: 44px; }
  .sop-clear, .sop-bg-btn { width: 44px; height: 44px; }
  .sop-align-btn, .sop-weight-btn { min-height: 44px; }
}
`;
