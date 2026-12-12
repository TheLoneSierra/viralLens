'use client';

import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { FileUp, LoaderCircle, Upload } from 'lucide-react';
import { api, humanizeApiError } from '@/lib/api';
import type { ViralDocument } from '@/lib/types';
import { useToast } from '@/components/toast-provider';
import { Button } from '@/components/ui';

const allowedExtensions = new Set(['pdf', 'docx', 'txt']);
const MAX_BYTES = 10 * 1024 * 1024;

export function UploadDropzone({ onUploaded, compact = false }: { onUploaded: (document: ViralDocument) => void; compact?: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  function validate(file: File): string | null {
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!allowedExtensions.has(extension)) return 'Choose a PDF, DOCX, or TXT file.';
    if (file.size === 0) return 'This file is empty. Choose a document with content.';
    if (file.size > MAX_BYTES) return 'Files must be 10 MB or smaller.';
    return null;
  }

  async function handleFile(file?: File) {
    if (!file || busy) return;
    const issue = validate(file);
    if (issue) { toast(issue, 'error'); return; }
    setBusy(true);
    try {
      const result = await api.upload(file);
      onUploaded(result.document);
      toast(`${file.name} is indexed and ready to use.`);
    } catch (error) {
      toast(humanizeApiError(error), 'error');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  function onChange(event: ChangeEvent<HTMLInputElement>) { void handleFile(event.target.files?.[0]); }
  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    void handleFile(event.dataTransfer.files[0]);
  }

  return (
    <div className={`dropzone ${dragging ? 'dragging' : ''} ${compact ? 'dropzone-compact' : ''}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
      <input ref={inputRef} type="file" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" onChange={onChange} hidden aria-label="Choose a PDF, DOCX, or TXT document" />
      <span className="dropzone-icon">{busy ? <LoaderCircle className="spin" size={18} /> : <FileUp size={18} />}</span>
      <div className="dropzone-copy"><strong>{busy ? 'Uploading & indexing…' : dragging ? 'Drop to add to your space' : 'Add a document to your space'}</strong><span>{busy ? 'We’ll let you know when it’s ready.' : 'PDF, DOCX or TXT · up to 10 MB'}</span></div>
      <Button className="dropzone-action" variant="secondary" disabled={busy} icon={busy ? <LoaderCircle className="spin" size={14} /> : <Upload size={14} />} onClick={() => inputRef.current?.click()}>{busy ? 'Working' : 'Choose file'}</Button>
    </div>
  );
}
