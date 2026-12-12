import { useEffect, useState } from 'react';

/** Number input with unit suffix. Keeps the typed text while invalid and only reports valid numbers. */
export function NumField({ label, unit, value, onChange, min, max, step = 0.1, title, allowEmpty, error, placeholder }: {
  label: string; unit?: string; value: number | null | undefined; onChange(v: number | null): void;
  min?: number; max?: number; step?: number; title?: string; allowEmpty?: boolean; error?: boolean; placeholder?: string;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  useEffect(() => { setText((cur) => (Number(cur) === value && cur !== '' ? cur : value == null ? '' : String(+value.toFixed(6)))); }, [value]);
  return (
    <label className={'field' + (error ? ' invalid' : '')} title={title}>
      <span>{label}</span>
      <span className="input-unit">
        <input type="number" value={text} min={min} max={max} step={step} placeholder={placeholder}
          onChange={(e) => {
            const s = e.target.value; setText(s);
            if (s === '') { if (allowEmpty) onChange(null); return; }
            const v = Number(s);
            if (Number.isFinite(v) && (min == null || v >= min) && (max == null || v <= max)) onChange(v);
          }} />
        {unit && <em>{unit}</em>}
      </span>
    </label>
  );
}

export function TextField({ label, value, onChange, placeholder, className, error }: { label: string; value: string; onChange(v: string): void; placeholder?: string; className?: string; error?: boolean }) {
  return (
    <label className={'field ' + (className ?? '') + (error ? ' invalid' : '')}>
      <span>{label}</span>
      <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** Save text as a file: native "Save as" in Chrome/Edge, download link elsewhere. */
export async function saveTextFile(name: string, text: string, mime = 'application/json') {
  const w = window as Window & { showSaveFilePicker?: (o: unknown) => Promise<FileSystemFileHandle> };
  if (w.showSaveFilePicker) {
    try {
      const h = await w.showSaveFilePicker({ suggestedName: name, types: [{ description: name, accept: { [mime]: ['.' + name.split('.').pop()] } }] });
      const s = await h.createWritable(); await s.write(text); await s.close();
      return true;
    } catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return true;
}
