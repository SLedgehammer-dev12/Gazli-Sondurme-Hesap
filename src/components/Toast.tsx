import { useEffect } from 'react';

const VISIBLE_MS = 20_000;

/** Geri alınabilir işlem bildirimi. Süre dolunca veya kapatılınca kalkar. */
export default function Toast({
  message,
  onUndo,
  onClose,
}: {
  message: string;
  onUndo: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const t = window.setTimeout(onClose, VISIBLE_MS);
    return () => window.clearTimeout(t);
  }, [message, onClose]);

  return (
    <div className="toast" role="status">
      <span>{message}</span>
      <button className="small" type="button" onClick={onUndo}>
        Geri al
      </button>
      <button className="ghost small" type="button" onClick={onClose} aria-label="Bildirimi kapat">
        Kapat
      </button>
    </div>
  );
}
