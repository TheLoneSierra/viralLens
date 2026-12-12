'use client';

import { useEffect } from 'react';
import { AlertTriangle, LoaderCircle } from 'lucide-react';
import { Button } from './ui';

export function ConfirmDialog({ open, title, description, confirmLabel = 'Confirm', busy = false, onCancel, onConfirm }: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) onCancel(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onCancel(); }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-description">
        <span className="modal-icon"><AlertTriangle size={17} /></span>
        <h2 id="confirm-title">{title}</h2>
        <p id="confirm-description">{description}</p>
        <div className="modal-actions"><Button variant="secondary" onClick={onCancel} disabled={busy}>Keep document</Button><Button variant="danger" onClick={onConfirm} disabled={busy} icon={busy ? <LoaderCircle className="spin" size={14} /> : undefined}>{busy ? 'Deleting…' : confirmLabel}</Button></div>
      </section>
    </div>
  );
}
