const fs = require('fs');
const path = require('path');
const { Octokit } = require('@octokit/rest');
const Canvas = require('canvas');

const CONFIG_PATH = path.join(__dirname, '..', 'README.template.i18n.json');

function readConfig() {
  return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
}

async function fetchRepos(username, octokit) {
  const repos = [];
  for await (const resp of octokit.paginate.iterator(octokit.repos.listForUser, { username, per_page: 100 })) {
    for (const r of resp.data) repos.push(r);
  }
  return repos;
}

function pickFeatured(repos, n = 6) {
  // Prefer pinned not available via API easily; use stars + recent push
  return repos
    .filter(r => !r.private)
    .sort((a, b) => (b.stargazers_count - a.stargazers_count) || (new Date(b.pushed_at) - new Date(a.pushed_at)))
    .slice(0, n);
}

function summarizeLangs(repos) {
  const map = new Map();
  for (const r of repos) {
    if (r.language) map.set(r.language, (map.get(r.language) || 0) + 1);
  }
  const arr = Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  return arr;
}

async function renderLangChart(langSummary, outPath) {
  const width = 800, height = 400;
  const canvas = Canvas.createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // simple bar chart
  ctx.fillStyle = '#0f1724';
  ctx.fillRect(0, 0, width, height);
  const total = langSummary.reduce((s, [,c])=>s+c, 0);
  const barW = 60;
  const gap = 20;
  let x = 80;
  ctx.fillStyle = '#ffffff';
  ctx.font = '18px Sans';
  ctx.fillText('Top Languages', 20, 30);
  let i = 0;
  for (const [lang, count] of langSummary) {
    const h = Math.max(20, (count / total) * 300);
    ctx.fillStyle = ['#ef4444','#f97316','#facc15','#4ade80','#34d399','#60a5fa'][i%6];
    ctx.fillRect(x, height - h - 50, barW, h);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(lang, x, height - 20);
    ctx.fillText(count.toString(), x, height - h - 60);
    x += barW + gap;
    i++;
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const out = fs.createWriteStream(outPath);
  const stream = canvas.createPNGStream();
  stream.pipe(out);
  await new Promise(resolve => out.on('finish', resolve));
}

function makeReadme(template, lang, data) {
  const t = template[lang];
  const header = `${t.header}\n\n${t.intro}\n`;
  const contact = `## ${t.contact}\n- ${t.email_label}: ${data.email}\n- ${t.linkedin_label}: ${data.linkedin}\n`;
  const featuredHeader = `## ${t.featured}\n${t.projects_section_intro}\n`;
  let projects = '';
  for (const r of data.featured) {
    projects += `### [${r.name}](${r.html_url})\n${r.description || ''}\n- ⭐ ${r.stargazers_count}  •  ${r.language || 'Unknown'}  •  ${r.status}\n\n`;
  }
  const imgs = `![Top languages](assets/lang-chart.png)\n\n`;
  return `${header}\n[${t.view_en}](./README.en.md)\n\n${imgs}\n${featuredHeader}\n${projects}\n${contact}`;
}

async function main() {
  const username = process.argv[2] || 'jesuszeus';
  const outDir = process.argv[3] || path.join(__dirname, '..');
  const outLang = process.env.README_LANG || 'es';
  const token = process.env.GITHUB_TOKEN;

  const template = readConfig();
  const octokit = new Octokit({ auth: token });
  const repos = await fetchRepos(username, octokit);
  const featured = pickFeatured(repos, 6);
  const langSummary = summarizeLangs(repos).slice(0,6);
  await renderLangChart(langSummary, path.join(outDir, 'assets', 'lang-chart.png'));
  const data = {
    email: 'Jesuszeus88@gmail.com',
    linkedin: 'https://www.linkedin.com/in/jes%C3%BAs-jos%C3%A9-valles-guerra-08293739/?skipRedirect=true',
    featured: featured.map(r=>({ name: r.name, html_url: r.html_url, description: r.description, stargazers_count: r.stargazers_count, language: r.language, status: r.archived? 'Archived':'Active' }))
  };
  const readme = makeReadme(template, 'es', data);
  const readmeEn = makeReadme(template, 'en', data);
  fs.writeFileSync(path.join(outDir, 'README.md'), readme);
  fs.writeFileSync(path.join(outDir, 'README.en.md'), readmeEn);
  fs.writeFileSync(path.join(outDir, 'data', 'repos-summary.json'), JSON.stringify(repos, null, 2));
  console.log('README and assets generated in', outDir);
}

main().catch(err=>{ console.error(err); process.exit(1); });
