// يولّد سجل التحديثات من تاريخ git: public/changelog.json وقسم في README.md
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const SEP = '\x1f', END = '\x1e';
const raw = execSync(`git log -n 40 --no-merges --pretty=format:%H${SEP}%an${SEP}%aI${SEP}%s${END}`, { encoding: 'utf8' });
const entries = raw.split(END).map(s => s.trim()).filter(Boolean).map(line => {
  const [sha, author, date, subject] = line.split(SEP);
  return { sha: sha.slice(0, 7), author, date, subject };
}).filter(e => !/^chore: تحديث سجل التحديثات/.test(e.subject));

writeFileSync('public/changelog.json', JSON.stringify({ generatedAt: new Date().toISOString(), entries }, null, 2) + '\n');

const repo = process.env.GITHUB_REPOSITORY || 'awqaflibya1/awqaf-social-tracker';
const rows = entries.slice(0, 15).map(e => {
  const d = new Date(e.date).toLocaleDateString('en-CA', { timeZone: 'Africa/Tripoli' });
  return `| ${d} | ${e.subject.replace(/\|/g, '\\|')} | ${e.author} | [\`${e.sha}\`](https://github.com/${repo}/commit/${e.sha}) |`;
});
const block = ['<!-- CHANGELOG:START -->', '| التاريخ | التحديث | بواسطة | الرمز |', '|---|---|---|---|', ...rows, '<!-- CHANGELOG:END -->'].join('\n');
let readme = readFileSync('README.md', 'utf8');
readme = /<!-- CHANGELOG:START -->[\s\S]*<!-- CHANGELOG:END -->/.test(readme)
  ? readme.replace(/<!-- CHANGELOG:START -->[\s\S]*<!-- CHANGELOG:END -->/, block)
  : readme.trimEnd() + '\n\n## آخر التحديثات\n\nيُحدَّث هذا القسم تلقائياً مع كل تعديل يُرفع إلى المستودع.\n\n' + block + '\n';
writeFileSync('README.md', readme);
console.log(`changelog: ${entries.length} entries`);
