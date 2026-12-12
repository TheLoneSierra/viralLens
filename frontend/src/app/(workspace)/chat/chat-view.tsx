'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { BookOpenText, Check, ChevronDown, CircleHelp, Copy, FileText, LoaderCircle, LockKeyhole, MessageSquareText, Plus, Send, Sparkles, X } from 'lucide-react';
import { api, humanizeApiError } from '@/lib/api';
import type { Citation, ViralDocument } from '@/lib/types';
import { useToast } from '@/components/toast-provider';
import { FileTypeIcon } from '@/components/ui';

type Message = { id: string; role: 'user' | 'assistant'; content: string; citations?: Citation[]; failed?: boolean };
const suggestions = [
  'What are the most important dates in these documents?',
  'Summarize the key responsibilities and owners.',
  'What does the policy say about time off?',
  'Find the deadlines I should know about.',
];

export default function ChatPage() {
  const toast = useToast();
  const [documents, setDocuments] = useState<ViralDocument[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sourcePanelOpen, setSourcePanelOpen] = useState(false);
  const [activeCitation, setActiveCitation] = useState<Citation | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [composerError, setComposerError] = useState('');
  const [copyId, setCopyId] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadDocuments = useCallback(async () => {
    setLoadingDocs(true);
    try {
      const response = await api.documents();
      setDocuments(response.documents);
      setSelectedIds((current) => current.filter((id) => response.documents.some((document) => document._id === id && document.status === 'ready')));
    } catch (error) { setComposerError(humanizeApiError(error)); }
    finally { setLoadingDocs(false); }
  }, []);
  useEffect(() => {
    const task = window.setTimeout(() => { void loadDocuments(); }, 0);
    return () => window.clearTimeout(task);
  }, [loadDocuments]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, loading]);

  const readyDocs = useMemo(() => documents.filter((document) => document.status === 'ready'), [documents]);
  const activeCount = selectedIds.length || readyDocs.length;

  function selectQuestion(text: string) {
    setQuestion(text);
    textareaRef.current?.focus();
  }

  function toggleDocument(id: string) {
    setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  async function sendQuestion(event?: FormEvent) {
    event?.preventDefault();
    const cleaned = question.trim();
    if (!cleaned || loading) return;
    if (readyDocs.length === 0) {
      setComposerError('Add and index a document before asking a question.');
      return;
    }
    setComposerError('');
    const userMessage: Message = { id: crypto.randomUUID(), role: 'user', content: cleaned };
    setMessages((current) => [...current, userMessage]);
    setQuestion('');
    if (textareaRef.current) textareaRef.current.style.height = '42px';
    setLoading(true);
    try {
      const response = await api.query({ question: cleaned, ...(selectedIds.length ? { documentIds: selectedIds } : {}) });
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'assistant', content: response.answer, citations: response.citations }]);
      setActiveCitation(response.citations[0] ?? null);
      setSourcePanelOpen(Boolean(response.citations.length));
    } catch (error) {
      const message = humanizeApiError(error);
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'assistant', content: message, failed: true }]);
    } finally { setLoading(false); }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendQuestion();
    }
  }

  async function copyAnswer(message: Message) {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopyId(message.id);
      window.setTimeout(() => setCopyId((current) => current === message.id ? null : current), 1800);
    } catch { toast('Copying is unavailable in this browser.', 'error'); }
  }

  return (
    <div className="chat-page">
      <div className="chat-topline">
        <div className="chat-topline-copy"><strong>Document conversation</strong><span>{loadingDocs ? 'Checking your sources…' : readyDocs.length ? `${activeCount} ${activeCount === 1 ? 'source' : 'sources'} in scope` : 'Your source list is empty'}</span></div>
        <button className="source-toggle" onClick={() => setSourcePanelOpen((current) => !current)} aria-expanded={sourcePanelOpen}><BookOpenText size={14} /> Sources {messages.some((message) => message.citations?.length) && <span className="source-count">{messages.reduce((sum, message) => sum + (message.citations?.length ?? 0), 0)}</span>}</button>
      </div>
      <div className={`chat-layout ${sourcePanelOpen ? 'with-source-panel' : ''}`}>
        <section className="chat-main" aria-label="Conversation">
          {messages.length === 0 ? (
            <div className="chat-empty">
              <div className="chat-empty-inner">
                <span className="chat-empty-mark"><MessageSquareText size={24} strokeWidth={1.55} /></span>
                <div className="eyebrow">A research space, grounded in your files</div>
                <h1>Your documents.<br />One conversation away.</h1>
                <p>Ask anything about your uploaded files. ViralLens finds the relevant information and shows you exactly where it came from.</p>
                {!loadingDocs && readyDocs.length === 0 ? <div className="chat-first-upload"><span><LockKeyhole size={13} /> Your sources stay private to your account</span><Link href="/documents" className="button button-primary"><Plus size={14} />Add your first document</Link></div> : <div className="suggestion-grid">{suggestions.map((item) => <button className="suggestion-chip" key={item} onClick={() => selectQuestion(item)}><Sparkles size={12} />{item}</button>)}</div>}
              </div>
            </div>
          ) : (
            <div className="chat-history" role="log" aria-live="polite" aria-label="Conversation messages">
              {messages.map((message) => <article className={`message-row ${message.role}`} key={message.id}>
                <span className="message-avatar" aria-hidden="true">{message.role === 'assistant' ? <span className="tiny-brand-lens" /> : <span className="user-message-mark">Y</span>}</span>
                <div className="message-content"><div className="message-label">{message.role === 'assistant' ? 'ViralLens' : 'You'}</div>
                  <div className={`message-bubble ${message.failed ? 'message-failed' : ''}`}>
                    {message.role === 'assistant' ? <div className="markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" /> }}>{message.content}</ReactMarkdown></div> : message.content}
                    {message.citations && message.citations.length > 0 && <div className="inline-citations">{message.citations.map((citation, index) => <button className="citation-pill" key={citation.chunkId} onClick={() => { setActiveCitation(citation); setSourcePanelOpen(true); }} aria-label={`Open source ${citation.documentName}${citation.pageNumber ? `, page ${citation.pageNumber}` : ''}`}><BookOpenText size={12} /><span>{citation.documentName}</span>{citation.pageNumber !== undefined && <span>· p. {citation.pageNumber}</span>}<span className="citation-index">{String(index + 1).padStart(2, '0')}</span></button>)}</div>}
                  </div>
                  {message.role === 'assistant' && !message.failed && <div className="answer-tools"><button className="answer-tool" onClick={() => void copyAnswer(message)}>{copyId === message.id ? <Check size={12} /> : <Copy size={12} />}{copyId === message.id ? 'Copied' : 'Copy answer'}</button>{message.citations?.length ? <span className="answer-verified"><Check size={11} /> {message.citations.length} verified source{message.citations.length === 1 ? '' : 's'}</span> : <span className="answer-unverified"><CircleHelp size={11} /> No source citations</span>}</div>}
                </div>
              </article>)}
              {loading && <article className="message-row assistant"><span className="message-avatar"><span className="tiny-brand-lens" /></span><div className="message-content"><div className="message-label">ViralLens</div><div className="message-bubble answer-loading"><LoaderCircle className="spin" size={15} /><span>Finding relevant passages and checking their context…</span></div></div></article>}
              <div ref={bottomRef} />
            </div>
          )}

          <div className="chat-composer"><div className="composer-relative">
            {pickerOpen && <div className="doc-picker" role="dialog" aria-label="Choose source documents"><div className="doc-picker-title"><span>Search across</span><button className="text-button" onClick={() => setSelectedIds([])}>Use all sources</button></div>{readyDocs.length === 0 ? <div className="picker-empty">No indexed documents yet. <Link href="/documents">Add a source</Link></div> : readyDocs.map((document) => <label className="doc-picker-item" key={document._id}><input type="checkbox" checked={selectedIds.includes(document._id)} onChange={() => toggleDocument(document._id)} /><FileTypeIcon document={document} size="small" /><span title={document.originalName}>{document.originalName}</span></label>)}</div>}
            <form className="composer-card" onSubmit={(event) => void sendQuestion(event)}>
              <div className="composer-select-row"><button type="button" className="doc-select-trigger" aria-expanded={pickerOpen} onClick={() => setPickerOpen((current) => !current)}><BookOpenText size={13} />{selectedIds.length ? `${selectedIds.length} selected` : 'All ready sources'}<span className="selected-count">{activeCount}</span><ChevronDown size={12} /></button><span className="composer-scope-note">{selectedIds.length ? 'Limited to your selection' : 'Search every ready document'}</span></div>
              <div className="composer-input-row"><textarea ref={textareaRef} className="composer-textarea" value={question} onChange={(event) => { setQuestion(event.target.value); event.currentTarget.style.height = '42px'; event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 150)}px`; }} onKeyDown={handleKeyDown} placeholder="Ask a question about your documents…" rows={1} maxLength={2000} aria-label="Ask a question about your documents" disabled={loading} /><button className="send-button" type="submit" aria-label="Send question" disabled={!question.trim() || loading || loadingDocs}><Send size={16} /></button></div>
              <div className="composer-foot"><span>Answers are grounded in your indexed documents.</span><span>{question.length}/2000</span></div>
            </form>
          </div>{composerError && <div className="composer-error" role="alert">{composerError}<button className="icon-button" aria-label="Dismiss message" onClick={() => setComposerError('')}><X size={13} /></button></div>}</div>
        </section>

        {sourcePanelOpen && <aside className="chat-source-panel surface-card" aria-label="Answer sources"><div className="source-panel-head"><div><strong>Source notes</strong><span>Check the passage behind an answer.</span></div><button className="icon-button source-close" onClick={() => setSourcePanelOpen(false)} aria-label="Close source notes"><X size={14} /></button></div>{activeCitation ? <div className="source-card active"><div className="source-card-top"><FileText size={14} />{activeCitation.documentName}</div><div className="source-card-meta">{activeCitation.pageNumber !== undefined ? `Page ${activeCitation.pageNumber} · ` : ''}Verified excerpt</div><div className="source-highlight">{activeCitation.excerpt}</div><div className="source-card-foot"><Check size={12} /> Citation returned by ViralLens</div><div className="source-id">Reference · {activeCitation.chunkId}</div></div> : <div className="source-empty"><div><BookOpenText size={22} /><p>When an answer cites a source, its passage will be gathered here for a closer read.</p></div></div>}<div className="source-privacy"><LockKeyhole size={12} /> No public document links are exposed.</div></aside>}
      </div>
    </div>
  );
}
