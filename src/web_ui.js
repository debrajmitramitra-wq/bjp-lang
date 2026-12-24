/**
 * Built-in `web` UI framework for BJP v0.5.0.
 * Antigravity-inspired ultra-clean, light, non-neon aesthetic with smooth spring physics,
 * interactive gravitational particle canvas, 3D card tilt, and scroll-driven animations.
 */

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function highlightBJP(code) {
  const TOKEN_RE =
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(#.*$)|\b(fn|struct|import|from|let|mut|if|elif|else|while|for|in|return|break|continue|and|or|not|true|false|dict|def)\b|\b(int|float|bool|str|void|self|i64|f64|String)\b|\b(\d[\d_]*(?:\.\d[\d_]*)?)\b|\b([A-Za-z_][A-Za-z0-9_]*)(?=\s*\()/gm;

  let out = '';
  let lastIdx = 0;
  for (const m of code.matchAll(TOKEN_RE)) {
    out += esc(code.slice(lastIdx, m.index));
    const [full, str, com, kw, typ, num, fn] = m;
    if (str) out += `<span class="tok-str">${esc(str)}</span>`;
    else if (com) out += `<span class="tok-com">${esc(com)}</span>`;
    else if (kw) out += `<span class="tok-kw">${esc(kw)}</span>`;
    else if (typ) out += `<span class="tok-type">${esc(typ)}</span>`;
    else if (num) out += `<span class="tok-num">${esc(num)}</span>`;
    else if (fn) out += `<span class="tok-fn">${esc(fn)}</span>`;
    else out += esc(full);
    lastIdx = m.index + full.length;
  }
  out += esc(code.slice(lastIdx));
  return out;
}

const ANTIGRAVITY_CSS = `
:root {
  --bg: #ffffff;
  --bg-soft: #f8fafc;
  --bg-pill: #f1f5f9;
  --ink: #0f172a;
  --ink-2: #475569;
  --ink-3: #64748b;
  --border: rgba(15, 23, 42, 0.08);
  --border-hover: rgba(15, 23, 42, 0.18);
  --primary: #1a73e8;
  --primary-dark: #1557b0;
  --primary-soft: rgba(26, 115, 232, 0.08);
  --success: #0d9488;
  --success-soft: rgba(13, 148, 136, 0.09);
  --code-bg: #111827;
  --code-bar: #0b1120;
  --ease-spring: cubic-bezier(0.16, 1, 0.3, 1);
}
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
html { scroll-behavior: smooth; }
body {
  background: var(--bg);
  color: var(--ink);
  font-family: 'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
  line-height: 1.65;
  -webkit-font-smoothing: antialiased;
  overflow-x: hidden;
}
.container { max-width: 1180px; margin: 0 auto; padding: 0 clamp(1.25rem, 4vw, 2.25rem); }
code {
  font-family: 'JetBrains Mono', Consolas, monospace;
  font-size: 0.87em;
  background: var(--bg-pill);
  color: var(--ink);
  padding: 0.14em 0.44em;
  border-radius: 6px;
}
pre code { background: none; color: inherit; padding: 0; font-size: 0.84rem; }

/* Top Scroll Progress Line */
.scroll-progress {
  position: fixed; top: 0; left: 0; height: 2.5px; width: 0%; z-index: 100;
  background: linear-gradient(90deg, var(--primary), #6366f1);
  transition: width 0.08s linear;
}

/* Floating Glass Navbar */
.navbar {
  position: sticky; top: 0; z-index: 60;
  background: rgba(255, 255, 255, 0.78);
  backdrop-filter: blur(18px) saturate(160%);
  border-bottom: 1px solid var(--border);
  transition: box-shadow 0.3s var(--ease-spring);
}
.navbar.scrolled { box-shadow: 0 8px 30px rgba(15, 23, 42, 0.05); }
.nav-inner { display: flex; align-items: center; justify-content: space-between; height: 68px; }
.logo { display: inline-flex; align-items: center; gap: 0.65rem; text-decoration: none; color: var(--ink); }
.logo-mark {
  display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px;
  background: var(--ink); color: #fff; font-family: 'JetBrains Mono', monospace;
  font-weight: 700; font-size: 0.78rem; transition: transform 0.35s var(--ease-spring);
}
.logo:hover .logo-mark { transform: rotate(-6deg) scale(1.06); }
.logo-word { font-weight: 700; font-size: 1.06rem; letter-spacing: -0.025em; }
.version-badge {
  font-family: 'JetBrains Mono', monospace; font-size: 0.7rem; font-weight: 600;
  padding: 0.18rem 0.55rem; border-radius: 999px;
  background: var(--primary-soft); color: var(--primary);
}
.nav-links { display: flex; gap: 0.35rem; }
.nav-links a {
  text-decoration: none; color: var(--ink-2); font-size: 0.88rem; font-weight: 500;
  padding: 0.45rem 0.85rem; border-radius: 999px; transition: all 0.25s var(--ease-spring);
}
.nav-links a:hover { color: var(--ink); background: var(--bg-pill); }
.nav-actions { display: flex; align-items: center; gap: 0.6rem; }

/* Tactile Pill Buttons */
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem;
  padding: 0.82rem 1.5rem; border-radius: 999px; font-family: inherit; font-size: 0.9rem;
  font-weight: 600; text-decoration: none; cursor: pointer; border: 1px solid transparent;
  transition: transform 0.35s var(--ease-spring), box-shadow 0.35s var(--ease-spring), background-color 0.2s, border-color 0.2s;
}
.btn-sm { padding: 0.54rem 1.15rem; font-size: 0.84rem; }
.btn-xs { padding: 0.42rem 0.9rem; font-size: 0.78rem; }
.btn-primary {
  background: var(--ink); color: #fff;
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.16);
}
.btn-primary:hover {
  background: var(--primary);
  transform: translateY(-2px) scale(1.02);
  box-shadow: 0 12px 24px rgba(26, 115, 232, 0.22);
}
.btn-secondary {
  background: rgba(255, 255, 255, 0.9); color: var(--ink);
  border-color: var(--border-hover); box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
}
.btn-secondary:hover {
  background: var(--bg); border-color: var(--ink); transform: translateY(-2px);
}

/* Antigravity Hero with Interactive Particle Field */
.hero {
  position: relative;
  padding: clamp(4.25rem, 8vw, 6.5rem) 0 clamp(3.5rem, 6vw, 5rem);
  overflow: hidden;
  border-bottom: 1px solid var(--border);
  background: radial-gradient(circle at 50% 0%, #f1f5fe 0%, #ffffff 68%);
}
#ag-particles {
  position: absolute; inset: 0; width: 100%; height: 100%; z-index: 0; pointer-events: none;
}
.hero-inner { position: relative; z-index: 2; text-align: center; display: flex; flex-direction: column; align-items: center; }
.release-chip {
  display: inline-flex; align-items: center; gap: 0.55rem;
  padding: 0.38rem 0.95rem; border-radius: 999px;
  border: 1px solid var(--border); background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(8px); font-size: 0.8rem; font-weight: 600; color: var(--ink-2);
  margin-bottom: 1.5rem; box-shadow: 0 4px 16px rgba(15, 23, 42, 0.05);
  animation: floatSlow 5s ease-in-out infinite;
}
.chip-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--success); }
@keyframes floatSlow {
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-5px); }
}
.hero-heading {
  font-size: clamp(2.7rem, 6vw, 4.6rem); font-weight: 700;
  line-height: 1.05; letter-spacing: -0.04em; color: var(--ink);
  max-width: 880px; margin-bottom: 1.25rem;
}
.text-accent {
  background: linear-gradient(120deg, var(--primary) 0%, #4f46e5 100%);
  -webkit-background-clip: text; background-clip: text; color: transparent;
}
.hero-lead {
  font-size: clamp(1.02rem, 1.5vw, 1.18rem); color: var(--ink-2);
  max-width: 630px; margin-bottom: 2rem;
}
.hero-cta-row { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.85rem; margin-bottom: 1.5rem; }
.cmd-bar {
  display: inline-flex; align-items: center; gap: 0.75rem; padding: 0.5rem 0.7rem 0.5rem 1.05rem;
  background: rgba(255, 255, 255, 0.92); backdrop-filter: blur(10px);
  border: 1px solid var(--border-hover); border-radius: 999px;
  font-family: 'JetBrains Mono', monospace; margin-bottom: 3rem;
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.05);
}
.cmd-prompt { color: var(--primary); font-weight: 700; }
.cmd-bar code { background: none; color: var(--ink); padding: 0; font-size: 0.83rem; }
.copy-btn {
  padding: 0.28rem 0.72rem; border-radius: 999px; border: 1px solid var(--border);
  background: var(--bg-soft); color: var(--ink-2); font-size: 0.74rem; font-weight: 600; cursor: pointer;
  transition: all 0.2s;
}
.copy-btn:hover { background: var(--ink); color: #fff; border-color: var(--ink); }

/* Floating 3D-Tilt Hero Code Stage */
.hero-stage {
  width: 100%; max-width: 820px; text-align: left;
  transition: transform 0.25s var(--ease-spring);
  will-change: transform;
}
.code-window {
  background: var(--code-bg); color: #e2e8f0; border-radius: 16px; overflow: hidden;
  border: 1px solid rgba(15, 23, 42, 0.16);
  box-shadow: 0 30px 70px -15px rgba(15, 23, 42, 0.24), 0 0 0 1px rgba(255, 255, 255, 0.06) inset;
}
.window-bar {
  display: flex; align-items: center; justify-content: space-between;
  padding: 0.75rem 1.1rem; background: var(--code-bar); border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
.window-dots { display: flex; gap: 6px; }
.dot { width: 10px; height: 10px; border-radius: 50%; background: #334155; }
.dot:nth-child(1) { background: #ef4444; } .dot:nth-child(2) { background: #f59e0b; } .dot:nth-child(3) { background: #10b981; }
.window-title { font-family: 'JetBrains Mono', monospace; font-size: 0.76rem; color: #94a3b8; }
.mini-run-btn {
  padding: 0.3rem 0.8rem; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08); color: #f8fafc; font-size: 0.74rem; font-weight: 600; cursor: pointer;
  transition: all 0.25s var(--ease-spring);
}
.mini-run-btn:hover { background: var(--primary); border-color: var(--primary); transform: scale(1.04); }
.code-pre { padding: 1.2rem 1.35rem; font-family: 'JetBrains Mono', monospace; font-size: 0.83rem; line-height: 1.65; overflow-x: auto; }
.hero-output-drawer { background: #0b1120; border-top: 1px solid rgba(255, 255, 255, 0.08); padding: 0.8rem 1.35rem; }
.drawer-label { font-family: 'JetBrains Mono', monospace; font-size: 0.66rem; letter-spacing: 0.1em; color: #64748b; margin-bottom: 0.25rem; }
.hero-output-drawer pre { font-family: 'JetBrains Mono', monospace; font-size: 0.8rem; color: #6ee7b7; white-space: pre-wrap; }
.window-status {
  display: flex; justify-content: space-between; padding: 0.55rem 1.2rem;
  background: var(--code-bar); border-top: 1px solid rgba(255, 255, 255, 0.08);
  font-family: 'JetBrains Mono', monospace; font-size: 0.73rem; color: #94a3b8;
}
.window-status strong { color: #f8fafc; }

.tok-kw { color: #93c5fd; font-weight: 500; }
.tok-type { color: #fde68a; }
.tok-str { color: #6ee7b7; }
.tok-num { color: #fda4af; }
.tok-fn { color: #c4b5fd; }
.tok-com { color: #64748b; font-style: italic; }

/* Marquee Capability Strip */
.marquee-band {
  overflow: hidden; border-bottom: 1px solid var(--border); background: var(--bg);
  padding: 0.95rem 0;
  mask-image: linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent);
}
.marquee-track {
  display: flex; gap: 2.5rem; width: max-content;
  font-size: 0.85rem; font-weight: 600; color: var(--ink-3); letter-spacing: 0.03em;
  animation: agMarquee 26s linear infinite;
}
.marquee-track span.dot-sep { color: var(--primary); }
@keyframes agMarquee { from { transform: translateX(0); } to { transform: translateX(-50%); } }

/* Spec Strip */
.spec-strip { border-bottom: 1px solid var(--border); background: var(--bg); padding: 2.5rem 0; }
.spec-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1.5rem; }
.spec-card { padding: 1.25rem; border-radius: 14px; background: var(--bg-soft); border: 1px solid var(--border); transition: transform 0.35s var(--ease-spring); }
.spec-card:hover { transform: translateY(-4px); }
.spec-val { display: block; font-size: 1.85rem; font-weight: 700; letter-spacing: -0.03em; color: var(--ink); }
.spec-lbl { font-size: 0.85rem; color: var(--ink-2); }

/* Sections & Smooth Scroll Reveal */
.section { padding: clamp(4.25rem, 7vw, 6rem) 0; }
.section-surface { background: var(--bg-soft); border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); }
.section-header { margin-bottom: 2.5rem; max-width: 700px; }
.section-kicker {
  display: inline-block; font-family: 'JetBrains Mono', monospace; font-size: 0.74rem;
  font-weight: 600; text-transform: uppercase; letter-spacing: 0.12em; color: var(--primary); margin-bottom: 0.5rem;
}
.section-header h2 { font-size: clamp(1.9rem, 3.6vw, 2.65rem); font-weight: 700; letter-spacing: -0.03em; line-height: 1.14; }
.section-desc { margin-top: 0.65rem; color: var(--ink-2); font-size: 1.02rem; }

.ag-reveal {
  opacity: 0;
  transform: translate3d(0, 28px, 0) scale(0.985);
  transition: opacity 0.75s var(--ease-spring), transform 0.75s var(--ease-spring);
}
.ag-reveal.is-in { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }

/* Interactive Spotlight Cards */
.cards-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.35rem; }
.bjp-card {
  position: relative; overflow: hidden;
  background: var(--bg); border: 1px solid var(--border); border-radius: 16px;
  padding: 1.85rem; display: flex; flex-direction: column; gap: 0.7rem;
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.03);
  transition: transform 0.4s var(--ease-spring), box-shadow 0.4s var(--ease-spring), border-color 0.3s;
}
.bjp-card::before {
  content: ''; position: absolute; inset: 0; opacity: 0; pointer-events: none;
  background: radial-gradient(380px circle at var(--mx, 50%) var(--my, 50%), rgba(26, 115, 232, 0.07), transparent 65%);
  transition: opacity 0.3s;
}
.bjp-card:hover::before { opacity: 1; }
.bjp-card:hover {
  transform: translateY(-6px);
  border-color: rgba(26, 115, 232, 0.3);
  box-shadow: 0 22px 44px -12px rgba(15, 23, 42, 0.1);
}
.card-tag {
  align-self: flex-start; font-family: 'JetBrains Mono', monospace; font-size: 0.72rem; font-weight: 600;
  color: var(--primary); background: var(--primary-soft); padding: 0.22rem 0.65rem; border-radius: 999px;
}
.bjp-card h3 { font-size: 1.12rem; font-weight: 700; letter-spacing: -0.015em; }
.bjp-card p { font-size: 0.92rem; color: var(--ink-2); }

/* Compare Grid */
.compare-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.25rem; }
.compare-card {
  background: var(--code-bg); color: #e2e8f0; border: 1px solid rgba(15, 23, 42, 0.15);
  border-radius: 16px; overflow: hidden; box-shadow: 0 12px 32px rgba(15, 23, 42, 0.08);
  transition: transform 0.4s var(--ease-spring), box-shadow 0.4s var(--ease-spring);
}
.compare-card:hover { transform: translateY(-5px); }
.compare-winner { border: 2px solid var(--primary); box-shadow: 0 20px 45px rgba(26, 115, 232, 0.16); }
.compare-head {
  display: flex; justify-content: space-between; align-items: center;
  padding: 0.8rem 1.1rem; background: var(--code-bar); border-bottom: 1px solid rgba(255, 255, 255, 0.08); font-weight: 600;
}
.lang-badge { font-size: 0.7rem; font-weight: 600; padding: 0.2rem 0.6rem; border-radius: 999px; background: #1e293b; color: #cbd5e1; }
.compare-winner .lang-badge { background: var(--primary); color: #fff; }

/* Pipeline & IDE */
.pipeline-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin-bottom: 1.1rem; }
.pipe-stage {
  flex: 1; min-width: 150px; display: flex; flex-direction: column;
  padding: 0.7rem 1rem; background: var(--bg); border: 1px solid var(--border); border-radius: 12px;
  transition: all 0.35s var(--ease-spring);
}
.pipe-stage.is-ok { border-color: rgba(13, 148, 136, 0.45); background: #f0fdfa; }
.pipe-stage.is-err { border-color: rgba(239, 68, 68, 0.45); background: #fef2f2; }
.pipe-step { font-family: 'JetBrains Mono', monospace; font-size: 0.68rem; color: var(--ink-3); text-transform: uppercase; }
.pipe-stage strong { font-family: 'JetBrains Mono', monospace; font-size: 0.83rem; color: var(--ink); }
.pipe-arrow { color: var(--ink-3); font-weight: 600; }

.ide-frame {
  border-radius: 16px; overflow: hidden; background: var(--code-bg);
  border: 1px solid var(--border-hover);
  box-shadow: 0 28px 65px -16px rgba(15, 23, 42, 0.22);
}
.ide-topbar {
  display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
  gap: 0.75rem; padding: 0.7rem 1rem; background: #f8fafc; border-bottom: 1px solid var(--border);
}
.ide-presets, .ide-controls { display: flex; flex-wrap: wrap; gap: 0.45rem; }
.preset-tab {
  padding: 0.4rem 0.8rem; border-radius: 999px; border: 1px solid transparent;
  background: transparent; color: var(--ink-2); font-family: 'JetBrains Mono', monospace; font-size: 0.78rem; cursor: pointer;
  transition: all 0.2s var(--ease-spring);
}
.preset-tab:hover { background: var(--bg-pill); color: var(--ink); }
.preset-tab.active { background: var(--ink); color: #fff; font-weight: 600; }
.ide-body { display: grid; grid-template-columns: 1.25fr 1fr; height: 400px; }
.ide-editor-wrap { display: flex; border-right: 1px solid rgba(255, 255, 255, 0.08); background: var(--code-bg); overflow: hidden; }
.gutter {
  padding: 1rem 0.7rem; font-family: 'JetBrains Mono', monospace; font-size: 0.84rem;
  line-height: 1.62; color: #64748b; text-align: right; user-select: none;
  border-right: 1px solid rgba(255, 255, 255, 0.08); min-width: 44px; overflow: hidden;
}
.editor-stack { position: relative; flex: 1; overflow: hidden; }
.editor-highlight, #code-editor {
  position: absolute; inset: 0; width: 100%; height: 100%; padding: 1rem; margin: 0; border: none;
  font-family: 'JetBrains Mono', monospace; font-size: 0.84rem; line-height: 1.62; tab-size: 4; white-space: pre; overflow: auto;
}
.editor-highlight { pointer-events: none; color: #e2e8f0; z-index: 1; }
#code-editor { z-index: 2; background: transparent; color: transparent; caret-color: #ffffff; outline: none; resize: none; }
.ide-terminal-wrap { display: flex; flex-direction: column; background: #0b1120; overflow: hidden; }
.terminal-bar {
  display: flex; justify-content: space-between; align-items: center; padding: 0.62rem 1rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08); font-family: 'JetBrains Mono', monospace; font-size: 0.72rem; color: #94a3b8;
}
.terminal-stats { color: #6ee7b7; }
.terminal-output {
  flex: 1; padding: 1rem; font-family: 'JetBrains Mono', monospace; font-size: 0.83rem;
  line-height: 1.62; color: #e2e8f0; white-space: pre-wrap; word-break: break-word; overflow: auto;
}
.terminal-output.is-error { color: #fca5a5; }
.wasm-hex-bar {
  display: flex; align-items: center; gap: 0.55rem; padding: 0.52rem 1rem;
  background: #111827; border-top: 1px solid rgba(255, 255, 255, 0.08); font-family: 'JetBrains Mono', monospace; font-size: 0.72rem; overflow-x: auto;
}
.wasm-hex-bar span { color: #94a3b8; white-space: nowrap; }
.wasm-hex-bar code { background: none; color: #93c5fd; padding: 0; white-space: nowrap; }

/* Docs Tour */
.docs-layout { display: grid; grid-template-columns: 245px 1fr; gap: 1.5rem; align-items: start; }
.docs-sidebar { display: flex; flex-direction: column; gap: 0.35rem; }
.doc-nav {
  text-align: left; padding: 0.68rem 1rem; border-radius: 10px; border: 1px solid transparent;
  background: transparent; color: var(--ink-2); font-family: inherit; font-size: 0.88rem; font-weight: 500; cursor: pointer;
  transition: all 0.25s var(--ease-spring);
}
.doc-nav:hover { background: var(--bg-pill); color: var(--ink); transform: translateX(3px); }
.doc-nav.active { background: var(--primary-soft); color: var(--primary); font-weight: 600; }
.docs-content {
  background: var(--bg); border: 1px solid var(--border); border-radius: 16px;
  padding: 1.85rem; box-shadow: 0 8px 24px rgba(15, 23, 42, 0.04);
}
.doc-article { animation: fadeSlide 0.35s var(--ease-spring); }
@keyframes fadeSlide { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
.doc-article h3 { font-size: 1.38rem; margin-bottom: 0.6rem; letter-spacing: -0.02em; }
.doc-article p { color: var(--ink-2); margin-bottom: 0.9rem; font-size: 0.95rem; }
.doc-bullets { margin: 0 0 1.25rem 1.2rem; color: var(--ink-2); font-size: 0.9rem; display: grid; gap: 0.45rem; }

/* Animated Benchmarks */
.bench-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.35rem; }
.bench-box {
  background: var(--bg); border: 1px solid var(--border); border-radius: 16px; padding: 1.65rem;
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.04); transition: transform 0.35s var(--ease-spring);
}
.bench-box:hover { transform: translateY(-4px); }
.bench-box-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.1rem; }
.speed-pill {
  font-family: 'JetBrains Mono', monospace; font-size: 0.76rem; font-weight: 600;
  padding: 0.22rem 0.65rem; border-radius: 999px; background: var(--success-soft); color: var(--success);
}
.b-row { display: grid; grid-template-columns: 96px 1fr 86px; align-items: center; gap: 0.75rem; font-size: 0.84rem; color: var(--ink-2); margin-top: 0.6rem; }
.b-track { height: 10px; border-radius: 999px; background: var(--bg-pill); overflow: hidden; }
.b-fill {
  height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--primary), #6366f1);
  width: 0%; transition: width 1.1s var(--ease-spring);
}
.b-fill.muted { background: #cbd5e1; }
.live-bench-banner {
  margin-bottom: 1.25rem; padding: 0.95rem 1.25rem; border-radius: 12px;
  background: var(--success-soft); font-family: 'JetBrains Mono', monospace; font-size: 0.84rem; color: var(--success);
}

/* Footer */
.footer { border-top: 1px solid var(--border); padding: 2.25rem 0; font-size: 0.86rem; color: var(--ink-2); background: var(--bg); }
.footer-row { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 1rem; }
.footer a { color: var(--ink); text-decoration: none; font-weight: 500; }

@media (max-width: 960px) {
  .hero-grid, .spec-grid, .cards-grid, .compare-grid, .ide-body, .docs-layout, .bench-grid { grid-template-columns: 1fr; }
  .ide-body { height: auto; }
  .ide-editor-wrap { min-height: 280px; border-right: none; border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
  .ide-terminal-wrap { min-height: 200px; }
  .pipe-arrow { display: none; }
  .docs-sidebar { flex-direction: row; flex-wrap: wrap; }
  .nav-links { display: none; }
}
`;

export const webUI = {
  page(title, navHtml, bodyHtml) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>${ANTIGRAVITY_CSS}</style>
</head>
<body>
  <div class="scroll-progress" id="scroll-progress"></div>
  ${navHtml}
  <main>${bodyHtml}</main>
  <script>
    // Scroll Progress & Navbar Shadow
    const bar = document.getElementById('scroll-progress');
    const nav = document.querySelector('.navbar');
    window.addEventListener('scroll', () => {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      if (bar && h > 0) bar.style.width = ((window.scrollY / h) * 100) + '%';
      if (nav) nav.classList.toggle('scrolled', window.scrollY > 12);
    }, { passive: true });

    // Copy buttons
    document.querySelectorAll('.copy-btn').forEach((b) => {
      b.addEventListener('click', async () => {
        await navigator.clipboard.writeText(b.dataset.copy || '');
        const old = b.textContent;
        b.textContent = 'Copied!';
        setTimeout(() => b.textContent = old, 1500);
      });
    });
  </script>
</body>
</html>`;
  },

  navbar(brand, badge, links, ctaLabel, ctaHref) {
    const linksHtml = links
      .map((item) => {
        const [label, href] = item.split('|');
        return `<a href="${esc(href)}">${esc(label)}</a>`;
      })
      .join('');
    return `<header class="navbar"><div class="container nav-inner">
      <a href="#top" class="logo">
        <span class="logo-mark">${esc(brand)}</span>
        <span class="logo-word">Boundless JIT</span>
        <span class="version-badge">${esc(badge)}</span>
      </a>
      <nav class="nav-links">${linksHtml}</nav>
      <div class="nav-actions">
        <a href="#playground" class="btn btn-secondary btn-sm">Playground</a>
        <a href="${esc(ctaHref)}" class="btn btn-primary btn-sm" ${ctaHref.endsWith('.zip') ? 'download' : ''}>${esc(ctaLabel)}</a>
      </div>
    </div></header>`;
  },

  hero(kicker, title, lead, ctaLabel, ctaHref, cmdText, sampleTitle, sampleCode) {
    return `<section id="top" class="hero">
      <canvas id="ag-particles" aria-hidden="true"></canvas>
      <div class="container hero-inner">
        <div class="release-chip"><span class="chip-dot"></span><span>${esc(kicker)}</span></div>
        <h1 class="hero-heading">${esc(title)} <span class="text-accent">Experience liftoff.</span></h1>
        <p class="hero-lead">${esc(lead)}</p>
        <div class="hero-cta-row">
          <a href="${esc(ctaHref)}" class="btn btn-primary" ${ctaHref.endsWith('.zip') ? 'download' : ''}>${esc(ctaLabel)}</a>
          <a href="#playground" class="btn btn-secondary">Explore Playground &rarr;</a>
        </div>
        <div class="cmd-bar">
          <span class="cmd-prompt">$</span>
          <code>${esc(cmdText)}</code>
          <button type="button" class="copy-btn" data-copy="${esc(cmdText)}">Copy</button>
        </div>
        <div class="hero-stage" id="hero-stage">
          <div class="code-window">
            <div class="window-bar">
              <div class="window-dots"><span class="dot"></span><span class="dot"></span><span class="dot"></span></div>
              <span class="window-title">${esc(sampleTitle)}</span>
              <button type="button" id="hero-run-btn" class="mini-run-btn">&#9654; Run Now</button>
            </div>
            <pre class="code-pre"><code id="hero-code-src" data-raw="${esc(sampleCode)}">${highlightBJP(sampleCode)}</code></pre>
            <div class="hero-output-drawer">
              <div class="drawer-label">WASM STDOUT</div>
              <pre id="hero-output-pre">Booting WebAssembly...</pre>
            </div>
            <div class="window-status"><span>Target: <strong>wasm32</strong></span><span id="hero-compile-stat">Speed: <strong>34.1x vs Python</strong></span></div>
          </div>
        </div>
      </div>
    </section>
    <div class="marquee-band" aria-hidden="true"><div class="marquee-track">
      <span>Zero Boilerplate</span><span class="dot-sep">&bull;</span><span>Rust-Style Immutability</span><span class="dot-sep">&bull;</span><span>Raw WebAssembly Bytecode</span><span class="dot-sep">&bull;</span><span>Built-in Web UI Module</span><span class="dot-sep">&bull;</span><span>Structs &amp; Dictionaries</span><span class="dot-sep">&bull;</span><span>Interactive CLI &amp; REPL</span><span class="dot-sep">&bull;</span>
      <span>Zero Boilerplate</span><span class="dot-sep">&bull;</span><span>Rust-Style Immutability</span><span class="dot-sep">&bull;</span><span>Raw WebAssembly Bytecode</span><span class="dot-sep">&bull;</span><span>Built-in Web UI Module</span><span class="dot-sep">&bull;</span><span>Structs &amp; Dictionaries</span><span class="dot-sep">&bull;</span><span>Interactive CLI &amp; REPL</span>
    </div></div>`;
  },

  specs(items) {
    const cols = items
      .map((item, idx) => {
        const [val, lbl] = item.split('|');
        return `<div class="spec-card ag-reveal" style="transition-delay:${idx * 70}ms"><span class="spec-val">${esc(val)}</span><span class="spec-lbl">${esc(lbl)}</span></div>`;
      })
      .join('');
    return `<section class="spec-strip"><div class="container spec-grid">${cols}</div></section>`;
  },

  section(id, kicker, heading, desc, innerHtml, alt = false) {
    return `<section id="${esc(id)}" class="section ${alt ? 'section-surface' : ''}"><div class="container">
      <div class="section-header ag-reveal">
        <span class="section-kicker">${esc(kicker)}</span>
        <h2>${esc(heading)}</h2>
        ${desc ? `<p class="section-desc">${esc(desc)}</p>` : ''}
      </div>
      ${innerHtml}
    </div></section>`;
  },

  cards(items) {
    const html = items
      .map((item, idx) => {
        const [tag, title, body, btnLabel, btnHref] = item.split('|');
        const btn = btnLabel
          ? `<a href="${esc(btnHref || '#')}" class="btn btn-primary btn-xs" ${btnHref?.endsWith('.zip') ? 'download' : ''} style="align-self:flex-start;margin-top:0.35rem">${esc(btnLabel)}</a>`
          : '';
        return `<article class="bjp-card ag-reveal" style="transition-delay:${idx * 85}ms"><span class="card-tag">${esc(tag)}</span><h3>${esc(title)}</h3><p>${esc(body)}</p>${btn}</article>`;
      })
      .join('');
    return `<div class="cards-grid">${html}</div>`;
  },

  compare(pyCode, rsCode, bjpCode) {
    return `<div class="compare-grid">
      <div class="compare-card ag-reveal"><div class="compare-head"><span>Python 3</span><span class="lang-badge">Untyped &amp; Slow</span></div><pre class="code-pre"><code>${highlightBJP(pyCode)}</code></pre></div>
      <div class="compare-card ag-reveal" style="transition-delay:90ms"><div class="compare-head"><span>Rust</span><span class="lang-badge">Heavy Boilerplate</span></div><pre class="code-pre"><code>${highlightBJP(rsCode)}</code></pre></div>
      <div class="compare-card compare-winner ag-reveal" style="transition-delay:180ms"><div class="compare-head"><span>BJP v0.5.0</span><span class="lang-badge">Clean + Safe + Fast</span></div><pre class="code-pre"><code>${highlightBJP(bjpCode)}</code></pre></div>
    </div>`;
  },

  code_block(title, code) {
    return `<div class="code-window ag-reveal">
      <div class="window-bar"><span class="window-title">${esc(title)}</span><button type="button" class="copy-btn" data-copy="${esc(code)}">Copy</button></div>
      <pre class="code-pre"><code>${highlightBJP(code)}</code></pre>
    </div>`;
  },

  playground() {
    return `<div class="pipeline-bar ag-reveal">
      <div class="pipe-stage" id="pipe-lex"><span class="pipe-step">1. Lexer</span><strong id="stat-tokens">-- tokens</strong></div>
      <span class="pipe-arrow">&rarr;</span>
      <div class="pipe-stage" id="pipe-parse"><span class="pipe-step">2. AST Parser</span><strong id="stat-ast">-- fns / -- structs</strong></div>
      <span class="pipe-arrow">&rarr;</span>
      <div class="pipe-stage" id="pipe-check"><span class="pipe-step">3. Type &amp; Safety</span><strong id="stat-check">Ready</strong></div>
      <span class="pipe-arrow">&rarr;</span>
      <div class="pipe-stage" id="pipe-wasm"><span class="pipe-step">4. Wasm Binary</span><strong id="stat-wasm">-- bytes</strong></div>
    </div>
    <div class="ide-frame ag-reveal">
      <div class="ide-topbar">
        <div class="ide-presets">
          <button type="button" class="preset-tab active" data-preset="hello">easy_start.bjp</button>
          <button type="button" class="preset-tab" data-preset="structs">structs.bjp</button>
          <button type="button" class="preset-tab" data-preset="collections">dicts.bjp</button>
          <button type="button" class="preset-tab" data-preset="fib">fib_speed.bjp</button>
          <button type="button" class="preset-tab" data-preset="safety">safety.bjp</button>
        </div>
        <div class="ide-controls">
          <button type="button" id="btn-download-wasm" class="btn btn-secondary btn-xs">Export .wasm</button>
          <button type="button" id="btn-check" class="btn btn-secondary btn-xs">Check</button>
          <button type="button" id="btn-run" class="btn btn-primary btn-xs">&#9654; Run (.wasm)</button>
        </div>
      </div>
      <div class="ide-body">
        <div class="ide-editor-wrap">
          <div class="gutter" id="editor-gutter">1</div>
          <div class="editor-stack">
            <pre class="editor-highlight" id="editor-highlight-wrap"><code id="code-highlight"></code></pre>
            <textarea id="code-editor" spellcheck="false" autocomplete="off"></textarea>
          </div>
        </div>
        <div class="ide-terminal-wrap">
          <div class="terminal-bar"><span>WASM OUTPUT</span><span id="run-stats" class="terminal-stats">Ready</span></div>
          <pre id="code-output" class="terminal-output">Click "Run (.wasm)" to compile &amp; run...</pre>
          <div class="wasm-hex-bar"><span>WASM BYTES:</span><code id="wasm-hex-preview">00 61 73 6d 01 00 00 00 ...</code></div>
        </div>
      </div>
    </div>
    <div id="docs-mount" style="margin-top:3rem"></div>
    <script type="module" src="/playground-widget.js"></script>`;
  },

  benchmarks(items) {
    const html = items
      .map((item, idx) => {
        const [title, speedup, bjpTime, pyTime, bjpPct] = item.split('|');
        return `<div class="bench-box ag-reveal" style="transition-delay:${idx * 100}ms">
          <div class="bench-box-top"><h3>${esc(title)}</h3><span class="speed-pill">${esc(speedup)}</span></div>
          <div class="b-row"><span>BJP (.wasm)</span><div class="b-track"><div class="b-fill" data-width="${esc(bjpPct)}%"></div></div><code>${esc(bjpTime)}</code></div>
          <div class="b-row"><span>Python 3.14</span><div class="b-track"><div class="b-fill muted" data-width="100%"></div></div><code>${esc(pyTime)}</code></div>
        </div>`;
      })
      .join('');
    return `<div style="margin-bottom:1.25rem"><button type="button" id="btn-live-bench" class="btn btn-primary btn-sm">&#9654; Run Live CPU Benchmark Now</button></div>
      <div id="live-bench-result" class="live-bench-banner" hidden></div>
      <div class="bench-grid">${html}</div>`;
  },

  footer(brand, credit, email) {
    return `<footer class="footer"><div class="container footer-row">
      <div><strong>${esc(brand)}</strong> &bull; ${esc(credit)} (<a href="mailto:${esc(email)}">${esc(email)}</a>)</div>
      <div style="display:flex;gap:1.5rem"><a href="#playground">Playground</a><a href="#download">Download</a><a href="#docs">Docs</a><a href="#top">Top &uarr;</a></div>
    </div></footer>`;
  },
};
