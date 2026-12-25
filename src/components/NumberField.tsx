import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { formatDecimal, parseDecimal } from '../lib/parse';

interface FormValidity {
  /** Alanın hatasını bildirir; null = geçerli. */
  report: (fieldId: string, message: string | null) => void;
  /** Form sıfırlanınca/senaryo yüklenince artar; geçersiz metinler temizlenir. */
  formVersion: number;
}

export const FormValidityContext = createContext<FormValidity>({ report: () => undefined, formVersion: 0 });

/**
 * Metin tabanlı sayı alanı. Virgül ve nokta ondalık ayırıcıdır. Okunamayan metin store'a
 * yazılmaz ve hata olarak bildirilir; böylece ekrandaki metinle hesap ayrışamaz.
 */
export default function NumberField(props: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  /** Değer bundan büyük olmalı (ör. ölçülerde 0). */
  above?: number;
  /** Bunun üstü engellenmez, yalnız uyarılır. */
  usualMax?: number;
  /** Alanlar arası kuralın hatası (ör. en yüksek < en düşük sıcaklık). */
  problem?: string | null;
  onChange: (v: number) => void;
  /** Verilirse boş alan geçerlidir ve bu işlev çağrılır (ör. tablo değerine dön). */
  onClear?: () => void;
  hint?: string;
}) {
  const { label, value, min, max, above, usualMax, problem, onChange, onClear, hint } = props;
  const { report, formVersion } = useContext(FormValidityContext);
  const id = useId();
  const editing = useRef(false);
  const [text, setText] = useState(() => formatDecimal(value));
  const [error, setError] = useState<string | null>(null);

  const setFieldError = (message: string | null) => {
    setError(message);
    report(id, message === null ? null : `${label}: ${message}`);
  };

  const showValue = () => {
    setText(formatDecimal(value));
    setError(null);
    report(id, null);
  };

  // Dışarıdan gelen değer (tablo değeri, senaryo) metinden farklıysa alan yenilenir.
  useEffect(() => {
    const parsed = parseDecimal(text);
    if (parsed.kind === 'ok' && parsed.value === value) return;
    if (parsed.kind === 'empty' && editing.current) return;
    showValue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useEffect(() => {
    showValue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formVersion]);

  useEffect(() => () => report(id, null), [id, report]);

  const handleChange = (next: string) => {
    editing.current = true;
    setText(next);
    const parsed = parseDecimal(next);
    if (parsed.kind === 'empty') {
      setFieldError(onClear ? null : 'değer girin');
      onClear?.();
    } else if (parsed.kind === 'invalid') {
      setFieldError(parsed.message);
    } else if (above !== undefined && parsed.value <= above) {
      setFieldError(`${formatDecimal(above)} değerinden büyük olmalı`);
    } else if (max !== undefined && parsed.value > max) {
      setFieldError(`en çok ${formatDecimal(max)} olabilir`);
    } else if (min !== undefined && parsed.value < min) {
      setFieldError(`en az ${formatDecimal(min)} olmalı`);
    } else {
      setFieldError(null);
      onChange(parsed.value);
    }
  };

  const shownError = error ?? problem ?? null;
  const unusual = shownError === null && usualMax !== undefined && value > usualMax;
  const noteId = `${id}-not`;

  return (
    <label className="field">
      <span>{label}</span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={text}
        aria-invalid={shownError !== null}
        aria-describedby={shownError !== null || unusual ? noteId : undefined}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={() => {
          editing.current = false;
          if (text.trim() === '') showValue();
        }}
      />
      {shownError !== null && (
        <small id={noteId} className="fielderror">
          {shownError}
        </small>
      )}
      {unusual && (
        <small id={noteId} className="fieldwarn">
          Alışılmadık büyüklükte. Değeri ve birimi kontrol edin.
        </small>
      )}
      {hint && <small>{hint}</small>}
    </label>
  );
}
