'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownWideNarrow, FileStack, MoreHorizontal, RotateCw, Search, Trash2, TriangleAlert, X } from 'lucide-react';
import { api, humanizeApiError } from '@/lib/api';
import type { ViralDocument } from '@/lib/types';
import { UploadDropzone } from '@/features/documents/upload-dropzone';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { useToast } from '@/components/toast-provider';
import { Button, EmptyState, FileTypeIcon, formatDate, formatFileSize, PageHeading, StatusBadge } from '@/components/ui';

type FileFilter = 'all' | 'pdf' | 'docx' | 'txt';
type StatusFilter = 'all' | 'ready' | 'processing' | 'failed';

function fileType(document: ViralDocument): Exclude<FileFilter, 'all'> {
  const ext = document.originalName.split('.').pop()?.toLowerCase();
  if (ext === 'pdf' || ext === 'docx') return ext;
  return 'txt';
}

export default function DocumentsPage() {
  const toast = useToast();
  const [documents, setDocuments] = useState<ViralDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [type, setType] = useState<FileFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'name'>('newest');
  const [menuId, setMenuId] = useState<string | null>(null);
  const [selected, setSelected] = useState<ViralDocument | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ViralDocument | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setDocuments((await api.documents()).documents); }
    catch (cause) { setError(humanizeApiError(cause)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    const task = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(task);
  }, [load]);

  const filtered = useMemo(() => documents.filter((document) => {
    const matchesName = document.originalName.toLowerCase().includes(search.trim().toLowerCase());
    const matchesType = type === 'all' || fileType(document) === type;
    const normalizedStatus = document.status === 'uploading' ? 'processing' : document.status;
    const matchesStatus = status === 'all' || normalizedStatus === status;
    return matchesName && matchesType && matchesStatus;
  }).sort((a, b) => sort === 'name' ? a.originalName.localeCompare(b.originalName) : sort === 'oldest' ? Date.parse(a.createdAt) - Date.parse(b.createdAt) : Date.parse(b.createdAt) - Date.parse(a.createdAt)), [documents, search, type, status, sort]);

  function onUploaded(document: ViralDocument) {
    setDocuments((current) => [document, ...current.filter((item) => item._id !== document._id)]);
  }

  async function removeDocument() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.deleteDocument(pendingDelete._id);
      setDocuments((current) => current.filter((document) => document._id !== pendingDelete._id));
      toast(`${pendingDelete.originalName} was deleted.`);
      setPendingDelete(null);
    } catch (cause) { toast(humanizeApiError(cause), 'error'); }
    finally { setDeleting(false); }
  }

  return (
    <>
      <PageHeading eyebrow="Your sources" title="Document library" description="A considered home for the files you’ve made searchable. Add, find and manage the sources behind your answers." actions={<Link className="button button-primary" href="/chat"><FileStack size={14} />Ask your sources</Link>} />
      <section className="library-upload"><UploadDropzone onUploaded={onUploaded} compact /></section>

      <div className="library-toolbar" aria-label="Filter and sort documents">
        <label className="search-box"><Search size={15} /><input className="text-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a document…" aria-label="Search documents by name" /></label>
        <div className="toolbar-spacer" />
        <label className="select-wrap"><span className="sr-only">Filter by file type</span><select className="select-input" value={type} onChange={(event) => setType(event.target.value as FileFilter)}><option value="all">All file types</option><option value="pdf">PDF</option><option value="docx">DOCX</option><option value="txt">TXT</option></select></label>
        <label className="select-wrap"><span className="sr-only">Filter by status</span><select className="select-input" value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)}><option value="all">All statuses</option><option value="ready">Ready</option><option value="processing">Processing</option><option value="failed">Failed</option></select></label>
        <label className="select-wrap sort-select"><ArrowDownWideNarrow size={14} /><span className="sr-only">Sort documents</span><select className="select-input" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name A–Z</option></select></label>
      </div>

      {error ? <div className="library-error"><TriangleAlert size={17} /><span>{error}</span><Button variant="secondary" icon={<RotateCw size={13} />} onClick={() => void load()}>Try again</Button></div> : loading ? <div className="library-loading"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div> : documents.length === 0 ? <div className="surface-card library-empty"><EmptyState icon={<FileStack size={21} />} title="A space for the useful details." description="Upload a PDF, DOCX or TXT file. Once it’s indexed, ask a question and we’ll point back to its source." /></div> : filtered.length === 0 ? <div className="surface-card library-empty"><EmptyState icon={<Search size={20} />} title="No documents match that search." description="Try another name, file type or status." action={<Button variant="quiet" icon={<X size={13} />} onClick={() => { setSearch(''); setType('all'); setStatus('all'); }}>Clear filters</Button>} /></div> : (
        <>
          <div className="library-result-count">{filtered.length} {filtered.length === 1 ? 'source' : 'sources'} <span>·</span> sorted by {sort === 'name' ? 'name' : 'date added'}</div>
          <div className="library-table" role="table" aria-label="Your documents">
            <div className="library-table-head" role="row"><span role="columnheader">Document</span><span role="columnheader">Added</span><span role="columnheader">Size</span><span role="columnheader">Status</span><span role="columnheader" aria-label="Actions" /></div>
            {filtered.map((document) => <div className="library-row" role="row" key={document._id}>
              <div className="library-file" role="cell"><FileTypeIcon document={document} /><div className="library-file-copy"><div className="library-file-name" title={document.originalName}>{document.originalName}</div><div className="library-file-sub">{fileType(document).toUpperCase()} · version {document.activeVersion || document.version}</div></div></div>
              <span className="library-cell" role="cell">{formatDate(document.createdAt)}</span>
              <span className="library-cell" role="cell">{formatFileSize(document.fileSize)}</span>
              <span role="cell"><StatusBadge status={document.status} /></span>
              <div className="library-menu" role="cell"><button className="icon-button" aria-label={`Actions for ${document.originalName}`} aria-expanded={menuId === document._id} onClick={() => setMenuId((current) => current === document._id ? null : document._id)}><MoreHorizontal size={17} /></button>{menuId === document._id && <div className="library-menu-pop"><button onClick={() => { setSelected(document); setMenuId(null); }}><FileStack size={13} />Document details</button><button onClick={() => { setPendingDelete(document); setMenuId(null); }}><Trash2 size={13} />Delete source</button></div>}</div>
            </div>)}
          </div>
          <div className="mobile-doc-grid">{filtered.map((document) => <article className="mobile-doc-card surface-card" key={document._id}><div className="mobile-doc-top"><FileTypeIcon document={document} /><div className="mobile-doc-copy"><div className="mobile-doc-name">{document.originalName}</div><div className="mobile-doc-meta">{fileType(document).toUpperCase()} · {formatFileSize(document.fileSize)}</div></div><StatusBadge status={document.status} /></div><div className="mobile-doc-bottom"><span className="library-cell">Added {formatDate(document.createdAt)}</span><div><button className="button button-quiet mobile-action" onClick={() => setSelected(document)}>Details</button><button className="button button-quiet mobile-action delete-text" onClick={() => setPendingDelete(document)}>Delete</button></div></div></article>)}</div>
        </>
      )}

      {selected && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}><section className="modal detail-modal" role="dialog" aria-modal="true" aria-labelledby="document-detail-title"><div className="detail-modal-head"><span className="file-icon"><FileStack size={17} /></span><button className="icon-button" aria-label="Close document details" onClick={() => setSelected(null)}><X size={15} /></button></div><div className="eyebrow">Document details</div><h2 id="document-detail-title" className="detail-title">{selected.originalName}</h2><dl className="detail-list"><div><dt>File type</dt><dd>{fileType(selected).toUpperCase()}</dd></div><div><dt>File size</dt><dd>{formatFileSize(selected.fileSize)}</dd></div><div><dt>Added</dt><dd>{formatDate(selected.createdAt)}</dd></div><div><dt>Processing</dt><dd><StatusBadge status={selected.status} /></dd></div><div><dt>Active version</dt><dd>{selected.activeVersion || 'Not indexed'}</dd></div></dl><p className="detail-privacy">Document contents stay private. This workspace does not expose a public file URL.</p></section></div>}
      <ConfirmDialog open={Boolean(pendingDelete)} title="Remove this source?" description={pendingDelete ? `${pendingDelete.originalName} and its indexed passages will be permanently removed from your workspace.` : ''} confirmLabel="Delete source" busy={deleting} onCancel={() => setPendingDelete(null)} onConfirm={() => void removeDocument()} />
    </>
  );
}
