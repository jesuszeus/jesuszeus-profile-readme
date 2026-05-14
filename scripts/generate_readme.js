const fs = require('fs');
const path = require('path');
const { Octokit } = require('@octokit/rest');
const QuickChart = require('quickchart-js');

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
  const labels = langSummary.map(l => l[0]);
  const data = langSummary.map(l => l[1]);
  const qc = new QuickChart();
  qc.setConfig({
    type: 'bar',
    data: { labels, datasets: [{ label: 'Repos', data }] },
    options: { plugins: { legend: { display: false } } }
  });
  qc.setWidth(800).setHeight(400).setBackgroundColor('#0f1724');
  const image = await qc.toBinary();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, image);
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
  fs.mkdirSync(path.join(outDir, 'data'), { recursive: true });
  fs.writeFileSync(path.join(outDir, 'data', 'repos-summary.json'), JSON.stringify(repos, null, 2));
  console.log('README and assets generated in', outDir);
}

main().catch(err=>{ console.error(err); process.exit(1); });
