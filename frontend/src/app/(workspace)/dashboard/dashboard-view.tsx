'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpenText, Check, Clock3, FileStack, FolderOpen, MessageSquareText, RotateCw, Sparkles, TriangleAlert } from 'lucide-react';
import { api, humanizeApiError } from '@/lib/api';
import type { ViralDocument } from '@/lib/types';
import { useAuth } from '@/features/auth/auth-provider';
import { UploadDropzone } from '@/features/documents/upload-dropzone';
import { Button, FileTypeIcon, formatDate, StatusBadge } from '@/components/ui';

export default function DashboardPage() {
  const { user } = useAuth();
  const [documents, setDocuments] = useState<ViralDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await api.documents();
      setDocuments(response.documents.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)));
    } catch (error) {
      setLoadError(humanizeApiError(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const task = window.setTimeout(() => { void loadDocuments(); }, 0);
    return () => window.clearTimeout(task);
  }, [loadDocuments]);

  const stats = useMemo(() => [
    { label: 'Total documents', value: documents.length, icon: FileStack },
    { label: 'Ready to ask', value: documents.filter((document) => document.status === 'ready').length, icon: Check },
    { label: 'Being indexed', value: documents.filter((document) => ['uploading', 'processing'].includes(document.status)).length, icon: Clock3 },
    { label: 'Need attention', value: documents.filter((document) => document.status === 'failed').length, icon: TriangleAlert },
  ], [documents]);
  const firstName = user?.name.trim().split(/\s+/)[0] || 'there';

  function onUploaded(document: ViralDocument) {
    setDocuments((current) => [document, ...current.filter((item) => item._id !== document._id)]);
  }

  return (
    <>
      <section className="dashboard-hero reveal">
        <div className="dashboard-hero-copy"><div className="eyebrow">Your knowledge workspace</div><h1>Good to have you<br />back, {firstName}.</h1><p>Your knowledge workspace is ready. Add a source or pick up where your curiosity left off.</p><Link className="button button-primary" href="/chat"><MessageSquareText size={15} />Ask your documents</Link></div>
        <div className="hero-insight" aria-label="A sample answer with a source citation"><div className="hero-insight-head"><span>One answer, in context</span><span>Source 01</span></div><div className="hero-insight-question">What matters is what you can verify.</div><div className="hero-insight-answer">“The answer is only as useful as the source behind it.”</div><div className="hero-insight-source"><BookOpenText size={12} /> Your documents, page by page</div></div>
      </section>

      <section className="stats-grid" aria-label="Document overview">
        {stats.map(({ label, value, icon: Icon }) => <article className="stat-card" key={label}><span className="stat-icon"><Icon size={17} /></span><span><strong className="stat-value">{loading ? '—' : value}</strong><span className="stat-label">{label}</span></span></article>)}
      </section>

      <div className="dashboard-lower">
        <section className="surface-card recent-card">
          <div className="section-title"><div><h2>Recently added</h2><p>Your latest sources, ready when you are.</p></div><Link className="quiet-link" href="/documents">View library <ArrowRight size={13} /></Link></div>
          {loadError ? <div className="inline-error"><TriangleAlert size={16} /><span>{loadError}</span><button className="inline-retry" onClick={() => void loadDocuments()} aria-label="Retry loading documents"><RotateCw size={14} /></button></div> : loading ? <div className="recent-loading"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div> : documents.length === 0 ? <div className="recent-empty"><span className="recent-empty-icon"><FolderOpen size={18} /></span><div><strong>Your library is waiting.</strong><span>Add a document and turn it into a source you can ask.</span></div></div> : <div className="recent-list">{documents.slice(0, 5).map((document) => <div className="recent-row" key={document._id}><FileTypeIcon document={document} size="small" /><div className="recent-main"><div className="recent-name" title={document.originalName}>{document.originalName}</div><div className="recent-meta">{formatDate(document.createdAt)}</div></div><StatusBadge status={document.status} /></div>)}</div>}
        </section>

        <section className="quick-card surface-card"><div><div className="quick-icon"><Sparkles size={16} /></div><div className="eyebrow">Make your space useful</div><h3>Find the detail<br />you didn’t know<br />you were missing.</h3><p>Ask a question across your PDFs, briefs and notes. ViralLens brings back the passage with it.</p></div><Link href="/chat"><Button variant="secondary" icon={<ArrowRight size={14} />}>Start a conversation</Button></Link></section>
      </div>

      <section className="dashboard-upload-section"><div className="section-title"><div><h2>Bring in a source</h2><p>We’ll read and index it before it appears as ready.</p></div></div><UploadDropzone onUploaded={onUploaded} compact /></section>
    </>
  );
}
