import Link from 'next/link';
import { ArrowDownRight, ArrowRight, BookOpenText, FileSearch2, LockKeyhole, MessageSquareQuote, Sparkles } from 'lucide-react';
import { BrandMark } from '@/components/ui';

export default function Home() {
  return (
    <main className="landing-page">
      <header className="landing-header">
        <Link href="/" aria-label="ViralLens home"><BrandMark /></Link>
        <nav className="landing-nav" aria-label="Main navigation">
          <a className="nav-link-text" href="#how-it-works">How it works</a>
          <a className="nav-link-text" href="#why-virallens">Why ViralLens</a>
          <Link href="/login">Sign in</Link>
          <Link className="button button-primary" href="/signup"><ArrowRight size={14} />Get started</Link>
        </nav>
      </header>

      <section className="landing-hero">
        <div className="landing-copy reveal">
          <div className="eyebrow landing-eyebrow"><span className="eyebrow-mark" /> Your knowledge, in focus</div>
          <h1>Everything you need to know is already <span>in your documents.</span></h1>
          <p>Upload your files. Ask better questions. Get answers grounded in your own information — with the page and passage to prove it.</p>
          <div className="landing-actions"><Link className="button button-primary" href="/signup"><ArrowRight size={15} />Build your knowledge space</Link><a className="text-link" href="#how-it-works">See how it works <ArrowDownRight size={14} /></a></div>
          <div className="landing-trust"><LockKeyhole size={13} /><span>Your files stay private to your workspace</span><span className="trust-divider" /> <span>Answers show their sources</span></div>
        </div>
        <div className="landing-art" aria-label="A document passage connected to its answer source">
          <div className="landing-doc">
            <div className="landing-doc-kicker">People & culture · handbook</div>
            <h3>Time away<br />from work</h3>
            <div className="landing-doc-line mid" /><div className="landing-doc-line" /><div className="landing-doc-line short" />
            <div className="landing-doc-highlight">Full-time employees receive 24 days of annual leave each calendar year.</div>
            <div className="landing-doc-line mid" /><div className="landing-doc-line short" />
          </div>
          <div className="landing-orb"><FileSearch2 size={27} strokeWidth={1.55} /></div>
          <div className="landing-citation">
            <div className="landing-citation-top"><span>Answer grounded in</span><span>01 / 01</span></div>
            <p>Employees receive <strong>24 days</strong> of annual leave each calendar year.</p>
            <div className="landing-citation-foot"><BookOpenText size={12} /> Employee handbook.pdf <span>· page 04</span></div>
          </div>
          <span className="art-index" aria-hidden="true">FIG. 01 &nbsp; SOURCE → ANSWER</span>
        </div>
      </section>

      <div className="landing-band" id="how-it-works">
        <strong>From scattered files to clear answers.</strong>
        <div className="landing-band-items"><span>PDF · DOCX · TXT</span><span>Private workspace</span><span>Verified citations</span></div>
      </div>

      <section className="landing-feature-grid" id="why-virallens" aria-label="ViralLens benefits">
        <article className="landing-feature"><span className="feature-number">01</span><FileSearch2 size={19} /><h3>Ask across your files</h3><p>Bring policies, briefs and notes into one focused workspace. Find the answer without opening every document.</p></article>
        <article className="landing-feature"><span className="feature-number">02</span><MessageSquareQuote size={19} /><h3>Answers with receipts</h3><p>Every response can point to its source passage and page, so you can verify the detail in context.</p></article>
        <article className="landing-feature"><span className="feature-number">03</span><LockKeyhole size={19} /><h3>Your workspace stays yours</h3><p>Documents are tied to your account. Sources are checked against the documents you own.</p></article>
      </section>

      <section className="landing-cta"><div><div className="eyebrow">A clearer way to work with information</div><h2 className="serif">Start with the knowledge<br />you already have.</h2></div><Link className="button button-primary" href="/signup"><Sparkles size={14} />Create your workspace</Link></section>
      <footer className="landing-bottom"><Link href="/" aria-label="ViralLens home"><BrandMark compact /></Link><span>ViralLens · Everything in focus.</span><span>Private by design</span></footer>
    </main>
  );
}
