import type { QueuedUploadFile } from '../types/hosting';

export interface HostingStarterTemplate {
  id: 'portfolio' | 'saas-landing' | 'link-hub' | 'docs-site';
  name: string;
  defaultSlug: string;
  tagline: string;
  category: string;
  files: Array<{ path: string; content: string; mimeType: string }>;
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function serializeTemplateForUpload(template: HostingStarterTemplate): QueuedUploadFile[] {
  return template.files.map((f) => {
    const bytes = new TextEncoder().encode(f.content);
    return {
      path: f.path,
      mimeType: f.mimeType,
      size: bytes.byteLength,
      contentBase64: utf8ToBase64(f.content),
    };
  });
}

export const HOSTING_STARTER_TEMPLATES: HostingStarterTemplate[] = [
  {
    id: 'portfolio',
    name: 'Portfolio & Showcase',
    defaultSlug: 'my-portfolio',
    tagline: 'Minimalist personal site with filterable work and theme switch',
    category: 'Personal',
    files: [
      {
        path: 'index.html',
        mimeType: 'text/html',
        content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Jordan Reyes · Designer &amp; Builder</title>
  <link rel="stylesheet" href="./styles.css" />
</head>
<body>
  <header class="topbar">
    <span class="brand">Jordan Reyes</span>
    <nav class="nav">
      <a href="#work">Selected Work</a>
      <a href="#about">About</a>
      <button id="themeToggle" class="theme-btn" type="button">Dark Mode</button>
    </nav>
  </header>

  <main class="container">
    <section class="hero">
      <p class="eyebrow">Product Engineering · Manila</p>
      <h1>Crafting fast web interfaces and thoughtful digital tools.</h1>
      <p class="lead">Hosted live on OneWall Edge. Explore selected systems, open-source experiments, and interactive prototypes below.</p>
      <div class="actions">
        <a class="btn-primary" href="#work">Explore Projects</a>
        <button id="copyEmailBtn" class="btn-secondary" type="button" data-email="hello@example.com">Copy Contact Email</button>
      </div>
    </section>

    <section id="work" class="section">
      <div class="section-head">
        <h2>Selected Work</h2>
        <div class="filters" role="group" aria-label="Filter projects">
          <button type="button" class="filter-btn active" data-filter="all">All</button>
          <button type="button" class="filter-btn" data-filter="web">Web Apps</button>
          <button type="button" class="filter-btn" data-filter="systems">Design Systems</button>
        </div>
      </div>

      <div class="grid" id="projectGrid">
        <article class="card" data-category="web">
          <span class="meta">Web Apps · 2026</span>
          <h3>Campus Schedule Engine</h3>
          <p>Conflict-free timetable planner built with zero-latency local indexing and instant share links.</p>
        </article>
        <article class="card" data-category="systems">
          <span class="meta">Design Systems · 2026</span>
          <h3>Editorial Type Scale Kit</h3>
          <p>Accessible contrast tokens and responsive fluid spacing primitives for multi-theme apps.</p>
        </article>
        <article class="card" data-category="web">
          <span class="meta">Web Apps · 2025</span>
          <h3>Live Study Room Board</h3>
          <p>Lightweight collaborative whiteboard and study timer for campus project groups.</p>
        </article>
      </div>
    </section>

    <section id="about" class="section about-row">
      <div>
        <h2>About</h2>
        <p>Focused on resilient static architectures, crisp typography, and software that feels immediate on every device.</p>
      </div>
      <dl class="stats">
        <div><dt>Latency</dt><dd>~18 ms</dd></div>
        <div><dt>Projects</dt><dd>14 shipped</dd></div>
      </dl>
    </section>
  </main>

  <footer class="footer">
    <span>Built with OneWall Web Hosting</span>
  </footer>
  <script src="./app.js"></script>
</body>
</html>`,
      },
      {
        path: 'styles.css',
        mimeType: 'text/css',
        content: `:root {
  --bg: #faf8f9;
  --surface: #ffffff;
  --text: #1c1014;
  --muted: #5c434b;
  --border: rgba(28, 16, 20, 0.1);
  --accent: #881337;
}
html.dark {
  --bg: #09090b;
  --surface: #141417;
  --text: #f4f4f5;
  --muted: #a1a1aa;
  --border: rgba(255, 255, 255, 0.1);
  --accent: #e11d48;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: var(--bg);
  color: var(--text);
  line-height: 1.6;
}
.topbar {
  max-width: 960px;
  margin: 0 auto;
  padding: 20px 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--border);
}
.brand { font-weight: 700; letter-spacing: -0.02em; }
.nav { display: flex; align-items: center; gap: 20px; font-size: 14px; }
.nav a { color: var(--muted); text-decoration: none; }
.nav a:hover { color: var(--text); }
.theme-btn {
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.container { max-width: 960px; margin: 0 auto; padding: 56px 24px 80px; }
.eyebrow { font-size: 13px; color: var(--accent); font-weight: 600; margin: 0 0 12px; }
h1 { font-size: clamp(2rem, 4vw, 3rem); line-height: 1.15; letter-spacing: -0.03em; margin: 0 0 16px; max-width: 18ch; }
.lead { max-width: 56ch; color: var(--muted); margin: 0 0 28px; }
.actions { display: flex; flex-wrap: wrap; gap: 12px; }
.btn-primary, .btn-secondary {
  display: inline-flex;
  align-items: center;
  padding: 10px 18px;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}
.btn-primary { background: var(--accent); color: #fff; border: 1px solid var(--accent); }
.btn-secondary { background: var(--surface); color: var(--text); border: 1px solid var(--border); }
.section { margin-top: 64px; }
.section-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 20px; }
h2 { font-size: 20px; margin: 0; }
.filters { display: flex; gap: 6px; }
.filter-btn {
  border: 1px solid var(--border);
  background: transparent;
  color: var(--muted);
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.filter-btn.active { background: var(--accent); border-color: var(--accent); color: #fff; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 20px;
}
.card .meta { font-size: 12px; color: var(--muted); display: block; margin-bottom: 8px; }
.card h3 { margin: 0 0 8px; font-size: 16px; }
.card p { margin: 0; font-size: 14px; color: var(--muted); }
.about-row { display: grid; grid-template-columns: 1.5fr 1fr; gap: 24px; padding-top: 32px; border-top: 1px solid var(--border); }
.stats { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 0; }
.stats dt { font-size: 12px; color: var(--muted); }
.stats dd { margin: 4px 0 0; font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; }
.footer { max-width: 960px; margin: 0 auto; padding: 24px; border-top: 1px solid var(--border); font-size: 12px; color: var(--muted); }
@media (max-width: 640px) { .about-row { grid-template-columns: 1fr; } }`,
      },
      {
        path: 'app.js',
        mimeType: 'application/javascript',
        content: `document.addEventListener('DOMContentLoaded', () => {
  const themeBtn = document.getElementById('themeToggle');
  const copyBtn = document.getElementById('copyEmailBtn');
  const filterBtns = document.querySelectorAll('.filter-btn');
  const cards = document.querySelectorAll('#projectGrid .card');

  themeBtn?.addEventListener('click', () => {
    const isDark = document.documentElement.classList.toggle('dark');
    themeBtn.textContent = isDark ? 'Light Mode' : 'Dark Mode';
  });

  copyBtn?.addEventListener('click', () => {
    const email = copyBtn.getAttribute('data-email') || 'hello@example.com';
    navigator.clipboard?.writeText(email).catch(() => {});
    const prev = copyBtn.textContent;
    copyBtn.textContent = 'Copied ' + email;
    setTimeout(() => { copyBtn.textContent = prev; }, 1800);
  });

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-filter') || 'all';
      filterBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      cards.forEach((card) => {
        const cat = card.getAttribute('data-category');
        card.style.display = target === 'all' || cat === target ? '' : 'none';
      });
    });
  });
});`,
      },
    ],
  },
  {
    id: 'saas-landing',
    name: 'Product Launch Page',
    defaultSlug: 'launch-app',
    tagline: 'Clean SaaS landing page with interactive pricing switch & FAQ',
    category: 'Marketing',
    files: [
      {
        path: 'index.html',
        mimeType: 'text/html',
        content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>PulseNote · Instant Study Briefs</title>
  <link rel="stylesheet" href="./styles.css" />
</head>
<body>
  <header class="header">
    <span class="logo">PulseNote</span>
    <nav class="nav">
      <a href="#features">Features</a>
      <a href="#pricing">Pricing</a>
      <a href="#faq">FAQ</a>
    </nav>
    <a class="cta" href="#pricing">Get Started</a>
  </header>

  <main class="main">
    <section class="hero">
      <p class="kicker">Static Edge App · Zero Cold Starts</p>
      <h1>Turn raw class notes into structured study sprints.</h1>
      <p class="sub">Organize reading lists, highlight key theorems, and review with spaced flashcards from any browser.</p>
      <a class="cta large" href="#pricing">View Plans</a>
    </section>

    <section id="features" class="features">
      <article class="panel">
        <h3>Instant Indexing</h3>
        <p>Search every definition across your semester notebooks in milliseconds.</p>
      </article>
      <article class="panel">
        <h3>Clean Exports</h3>
        <p>Print clean exam sheets or share read-only links with your study circle.</p>
      </article>
      <article class="panel">
        <h3>Offline Ready</h3>
        <p>Built cleanly as fast static assets that load reliably even on weak campus Wi-Fi.</p>
      </article>
    </section>

    <section id="pricing" class="pricing">
      <div class="pricing-head">
        <h2>Simple Transparent Pricing</h2>
        <div class="billing-toggle" role="group" aria-label="Billing interval">
          <button type="button" class="bill-btn active" data-plan="monthly">Monthly</button>
          <button type="button" class="bill-btn" data-plan="annual">Annual (Save 20%)</button>
        </div>
      </div>
      <div class="tier-grid">
        <div class="tier">
          <h3>Starter</h3>
          <p class="price">$0 <span>/ forever</span></p>
          <p class="desc">Up to 3 active study decks and unlimited Markdown notes.</p>
        </div>
        <div class="tier featured">
          <h3>Pro Scholar</h3>
          <p class="price" id="proPrice">$9 <span>/ month</span></p>
          <p class="desc">Unlimited decks, custom study schedules, and group sharing.</p>
        </div>
      </div>
    </section>

    <section id="faq" class="faq">
      <h2>Frequently Asked Questions</h2>
      <details open>
        <summary>Can I customize this site with my own branding?</summary>
        <p>Yes — edit the HTML, CSS, or JavaScript files and redeploy anytime in seconds.</p>
      </details>
      <details>
        <summary>Does it work on mobile and desktop?</summary>
        <p>Every layout block adapts cleanly across phones, tablets, and widescreen displays.</p>
      </details>
    </section>
  </main>
  <script src="./app.js"></script>
</body>
</html>`,
      },
      {
        path: 'styles.css',
        mimeType: 'text/css',
        content: `* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: #ffffff;
  color: #111827;
  line-height: 1.6;
}
.header {
  max-width: 1040px;
  margin: 0 auto;
  padding: 18px 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid #e5e7eb;
}
.logo { font-weight: 800; font-size: 18px; letter-spacing: -0.02em; }
.nav { display: flex; gap: 24px; font-size: 14px; }
.nav a { color: #4b5563; text-decoration: none; }
.nav a:hover { color: #111827; }
.cta {
  padding: 8px 16px;
  border-radius: 10px;
  background: #881337;
  color: #fff;
  text-decoration: none;
  font-size: 13px;
  font-weight: 600;
}
.cta.large { padding: 12px 22px; font-size: 15px; display: inline-block; }
.main { max-width: 1040px; margin: 0 auto; padding: 64px 24px 88px; }
.hero { max-width: 640px; }
.kicker { font-size: 13px; font-weight: 600; color: #881337; margin: 0 0 12px; }
h1 { font-size: clamp(2.1rem, 4.5vw, 3.25rem); line-height: 1.12; letter-spacing: -0.03em; margin: 0 0 16px; }
.sub { color: #4b5563; font-size: 17px; margin: 0 0 28px; }
.features { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-top: 64px; }
.panel { border: 1px solid #e5e7eb; border-radius: 14px; padding: 22px; background: #fafafa; }
.panel h3 { margin: 0 0 8px; font-size: 16px; }
.panel p { margin: 0; font-size: 14px; color: #4b5563; }
.pricing { margin-top: 72px; }
.pricing-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 24px; }
.billing-toggle { display: inline-flex; padding: 4px; border-radius: 10px; background: #f3f4f6; gap: 4px; }
.bill-btn { border: 0; background: transparent; padding: 7px 14px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; color: #4b5563; }
.bill-btn.active { background: #fff; color: #111827; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
.tier-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; }
.tier { border: 1px solid #e5e7eb; border-radius: 16px; padding: 26px; }
.tier.featured { border-color: #881337; }
.tier h3 { margin: 0 0 10px; }
.price { font-size: 32px; font-weight: 800; margin: 0 0 10px; font-variant-numeric: tabular-nums; }
.price span { font-size: 14px; font-weight: 500; color: #6b7280; }
.desc { margin: 0; font-size: 14px; color: #4b5563; }
.faq { margin-top: 72px; max-width: 680px; }
details { border-bottom: 1px solid #e5e7eb; padding: 14px 0; }
summary { font-weight: 600; cursor: pointer; }
details p { margin: 8px 0 0; font-size: 14px; color: #4b5563; }`,
      },
      {
        path: 'app.js',
        mimeType: 'application/javascript',
        content: `document.addEventListener('DOMContentLoaded', () => {
  const proPrice = document.getElementById('proPrice');
  const buttons = document.querySelectorAll('.bill-btn');
  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const plan = btn.getAttribute('data-plan');
      buttons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (proPrice) {
        proPrice.innerHTML = plan === 'annual' ? '$7 <span>/ month billed yearly</span>' : '$9 <span>/ month</span>';
      }
    });
  });
});`,
      },
    ],
  },
  {
    id: 'link-hub',
    name: 'Link-in-Bio Card',
    defaultSlug: 'my-links',
    tagline: 'Mobile-first personal link hub with interactive share button',
    category: 'Social',
    files: [
      {
        path: 'index.html',
        mimeType: 'text/html',
        content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Alex Rivera · Links</title>
  <link rel="stylesheet" href="./styles.css" />
</head>
<body>
  <main class="shell">
    <section class="profile">
      <div class="avatar">AR</div>
      <h1>Alex Rivera</h1>
      <p class="bio">CS Junior · Campus Tech Lead · Sharing tools, notes, and weekend builds.</p>
    </section>

    <nav class="links" aria-label="Featured links">
      <a class="link-card" href="#portfolio">
        <span class="title">Personal Portfolio &amp; Case Studies</span>
        <span class="meta">Updated this week</span>
      </a>
      <a class="link-card" href="#notes">
        <span class="title">CS Algorithms Study Sheet</span>
        <span class="meta">Free PDF &amp; summaries</span>
      </a>
      <a class="link-card" href="#club">
        <span class="title">Campus Builders Meetup RSVP</span>
        <span class="meta">Fridays · Room 302</span>
      </a>
      <button id="shareBtn" class="share-btn" type="button">Copy Page Link</button>
    </nav>
  </main>
  <script src="./app.js"></script>
</body>
</html>`,
      },
      {
        path: 'styles.css',
        mimeType: 'text/css',
        content: `* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: linear-gradient(160deg, #faf7f8 0%, #f3e8ec 100%);
  color: #1c1014;
  display: flex;
  justify-content: center;
  padding: 40px 18px;
}
.shell { width: 100%; max-width: 440px; }
.profile { text-align: center; margin-bottom: 28px; }
.avatar {
  width: 72px;
  height: 72px;
  margin: 0 auto 14px;
  border-radius: 20px;
  background: #881337;
  color: #fff;
  font-weight: 700;
  font-size: 22px;
  display: grid;
  place-items: center;
}
h1 { margin: 0 0 8px; font-size: 24px; letter-spacing: -0.02em; }
.bio { margin: 0; font-size: 14px; color: #5c434b; line-height: 1.5; }
.links { display: flex; flex-direction: column; gap: 12px; }
.link-card {
  display: block;
  padding: 16px 18px;
  border-radius: 14px;
  background: #ffffff;
  border: 1px solid rgba(136, 19, 55, 0.12);
  text-decoration: none;
  color: inherit;
  transition: transform 0.15s ease, border-color 0.15s ease;
}
.link-card:hover { transform: translateY(-2px); border-color: #881337; }
.link-card .title { display: block; font-weight: 600; font-size: 15px; }
.link-card .meta { display: block; font-size: 12px; color: #6f545d; margin-top: 2px; }
.share-btn {
  margin-top: 8px;
  padding: 12px 16px;
  border-radius: 12px;
  border: 0;
  background: #881337;
  color: #fff;
  font-weight: 600;
  font-size: 14px;
  cursor: pointer;
}`,
      },
      {
        path: 'app.js',
        mimeType: 'application/javascript',
        content: `document.getElementById('shareBtn')?.addEventListener('click', (e) => {
  const btn = e.currentTarget;
  navigator.clipboard?.writeText(window.location.href).catch(() => {});
  btn.textContent = 'Copied Link to Clipboard';
  setTimeout(() => { btn.textContent = 'Copy Page Link'; }, 1800);
});`,
      },
    ],
  },
  {
    id: 'docs-site',
    name: 'Docs & Knowledge Base',
    defaultSlug: 'project-docs',
    tagline: 'Searchable documentation portal with instant section switching',
    category: 'Documentation',
    files: [
      {
        path: 'index.html',
        mimeType: 'text/html',
        content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Handbook · Documentation</title>
  <link rel="stylesheet" href="./styles.css" />
</head>
<body>
  <div class="layout">
    <aside class="sidebar">
      <div class="brand">Project Handbook</div>
      <input id="docSearch" type="search" placeholder="Filter sections..." aria-label="Filter sections" />
      <nav id="docNav" class="doc-nav">
        <button type="button" class="doc-link active" data-doc="intro">01. Overview</button>
        <button type="button" class="doc-link" data-doc="quickstart">02. Quickstart</button>
        <button type="button" class="doc-link" data-doc="deployment">03. Deployment</button>
      </nav>
    </aside>
    <main class="content" id="docContent">
      <h1>01. Overview</h1>
      <p>Welcome to your lightweight static documentation portal. Edit the sections in <code>index.html</code> and <code>app.js</code> to publish product guides, class syllabi, or club handbooks.</p>
      <pre><code>npm run build
# Upload dist/ or a ZIP archive directly in OneWall My Websites</code></pre>
    </main>
  </div>
  <script src="./app.js"></script>
</body>
</html>`,
      },
      {
        path: 'styles.css',
        mimeType: 'text/css',
        content: `* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: #ffffff;
  color: #18181b;
}
.layout { display: grid; grid-template-columns: 260px 1fr; min-height: 100vh; }
.sidebar {
  border-right: 1px solid #e4e4e7;
  background: #fafafa;
  padding: 24px 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.brand { font-weight: 700; font-size: 16px; padding: 0 6px; }
#docSearch {
  width: 100%;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid #d4d4d8;
  font-size: 13px;
}
.doc-nav { display: flex; flex-direction: column; gap: 4px; }
.doc-link {
  text-align: left;
  border: 0;
  background: transparent;
  padding: 8px 10px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  color: #52525b;
  cursor: pointer;
}
.doc-link.active { background: #881337; color: #fff; font-weight: 600; }
.content { max-width: 720px; padding: 48px 40px; line-height: 1.7; }
h1 { margin: 0 0 14px; font-size: 28px; letter-spacing: -0.02em; }
pre {
  background: #18181b;
  color: #f4f4f5;
  padding: 16px;
  border-radius: 10px;
  overflow-x: auto;
  font-size: 13px;
}
@media (max-width: 720px) {
  .layout { grid-template-columns: 1fr; }
  .sidebar { border-right: 0; border-bottom: 1px solid #e4e4e7; }
  .content { padding: 28px 20px; }
}`,
      },
      {
        path: 'app.js',
        mimeType: 'application/javascript',
        content: `const DOC_SECTIONS = {
  intro: {
    title: '01. Overview',
    body: '<p>Welcome to your lightweight static documentation portal. Edit the sections in <code>index.html</code> and <code>app.js</code> to publish product guides, class syllabi, or club handbooks.</p><pre><code>npm run build\n# Upload dist/ or a ZIP archive directly in OneWall My Websites</code></pre>',
  },
  quickstart: {
    title: '02. Quickstart',
    body: '<p>Drop your HTML, CSS, JavaScript, or framework build folder into OneWall My Websites. Subdomains and public URLs verify automatically before publishing.</p>',
  },
  deployment: {
    title: '03. Deployment',
    body: '<p>Each publish stores an immutable snapshot so you can preview versions, unpublish instantly, or roll back to any prior release.</p>',
  },
};

const contentEl = document.getElementById('docContent');
const searchEl = document.getElementById('docSearch');
const navBtns = document.querySelectorAll('.doc-link');

navBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.getAttribute('data-doc');
    const sec = DOC_SECTIONS[key];
    if (!sec || !contentEl) return;
    navBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    contentEl.innerHTML = '<h1>' + sec.title + '</h1>' + sec.body;
  });
});

searchEl?.addEventListener('input', () => {
  const q = searchEl.value.trim().toLowerCase();
  navBtns.forEach((btn) => {
    const match = btn.textContent.toLowerCase().includes(q);
    btn.style.display = match ? '' : 'none';
  });
});`,
      },
    ],
  },
];
