#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

function argValue(name) {
  const prefix = `--${name}=`;
  const match = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}

const root = path.resolve(argValue('root') ?? process.cwd());
const blogDir = path.join(root, 'src', 'content', 'blog');
const today = argValue('date') ?? process.env.PUBLISH_DATE ?? new Date().toISOString().slice(0, 10);
const dryRun = process.argv.includes('--dry-run') || process.env.DRY_RUN === 'true';

if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) {
  console.error(`[publish-scheduled] invalid date: ${today}`);
  process.exit(2);
}

function writeOutputs(values) {
  if (!process.env.GITHUB_OUTPUT) return;
  for (const [key, value] of Object.entries(values)) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
  }
}

let files;
try {
  files = (await readdir(blogDir)).filter((name) => name.endsWith('.md')).sort();
} catch (error) {
  console.error(`[publish-scheduled] cannot read ${blogDir}: ${error.message}`);
  process.exit(2);
}

const due = [];

for (const file of files) {
  const fullPath = path.join(blogDir, file);
  const source = await readFile(fullPath, 'utf8');
  const match = source.match(/^(---\r?\n)([\s\S]*?)(\r?\n---(?:\r?\n|$))/);
  if (!match) continue;

  const frontmatter = match[2];
  const draft = frontmatter.match(/^draft:\s*(true|false)\s*$/mi);
  if (!draft || draft[1].toLowerCase() !== 'true') continue;

  const pubDate = frontmatter.match(/^pubDate:\s*['"]?(\d{4}-\d{2}-\d{2})['"]?\s*$/mi);
  if (!pubDate) continue;

  if (pubDate[1] > today) continue;

  due.push({ file, fullPath, source, match, pubDate: pubDate[1] });
}

if (due.length === 0) {
  console.log(`[publish-scheduled] no drafts due on or before ${today}`);
  writeOutputs({ published: 'false', would_publish: 'false', due_slugs: '' });
  process.exit(0);
}

const slugs = [];

for (const item of due) {
  const updatedFrontmatter = item.match[2].replace(
    /^draft:\s*true([ \t]*)(\r?)$/mi,
    'draft: false$1$2',
  );
  if (updatedFrontmatter === item.match[2]) {
    console.error(`[publish-scheduled] could not flip draft in ${item.fullPath}`);
    process.exit(2);
  }

  if (!dryRun) {
    const updated =
      item.source.slice(0, item.match.index) +
      item.match[1] +
      updatedFrontmatter +
      item.match[3] +
      item.source.slice(item.match.index + item.match[0].length);
    await writeFile(item.fullPath, updated, 'utf8');
  }

  const slug = item.file.replace(/\.md$/, '');
  slugs.push(slug);
  console.log(
    `${dryRun ? 'WOULD PUBLISH' : 'PUBLISHED'} ${slug} (scheduled ${item.pubDate}, today ${today})`,
  );
}

writeOutputs({
  published: dryRun ? 'false' : 'true',
  would_publish: dryRun ? 'true' : 'false',
  due_slugs: slugs.join(','),
});
