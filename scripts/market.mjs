import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sdk = resolve(process.env.MEWZICH_SDK_ROOT || join(root, '..', 'MewZich'));
const repository = 'adoin/MewZich-plugins';
const repositoryId = 1478676940;
const output = resolve(process.env.MEWZICH_PACKAGE_DIR || join(root, 'dist'));
const mode = process.argv[2] || 'validate';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function execute(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, ...options });
  if (result.error || result.status !== 0) throw new Error(`${command} failed (${result.status ?? 'start'}): ${(result.stderr || '').slice(0, 1200)}`);
  return result.stdout;
}
function gitRevision(path) {
  const result = spawnSync('git', ['-C', path, 'rev-parse', '--verify', 'HEAD'], { encoding: 'utf8' });
  const revision = result.stdout?.trim();
  return result.status === 0 && /^[a-f0-9]{40}$/.test(revision) ? revision : null;
}
function api(path, missing = false) {
  const result = spawnSync('gh', ['api', path], { cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (missing && /HTTP 404/.test(result.stderr || '')) return null;
    throw new Error(`GitHub API failed for ${path}: ${(result.stderr || '').slice(0, 500)}`);
  }
  return JSON.parse(result.stdout);
}
function assetBytes(asset) {
  const bytes = execute('gh', ['api', `repos/${repository}/releases/assets/${asset.id}`, '-H', 'Accept: application/octet-stream'], { encoding: null, maxBuffer: 1024 * 1024 });
  if (bytes.length > 1024 * 1024) throw new Error('Release metadata exceeds limit');
  return bytes;
}
function assetJson(release, name) {
  const asset = release.assets.find(a => a.name === name);
  if (!asset) throw new Error(`${release.tag_name}: missing ${name}`);
  return JSON.parse(assetBytes(asset).toString('utf8'));
}
function compare(a, b) { const x = a.split('.').map(Number), y = b.split('.').map(Number); for(let i=0;i<3;i++) { if(x[i]!==y[i]) return x[i]-y[i]; } return 0; }
// The tags endpoint never returns drafts, so fall back to the release list
// (which includes drafts for a token with contents:write).
function findRelease(tag) {
  const published = api(`repos/${repository}/releases/tags/${encodeURIComponent(tag)}`, true);
  if (published) return published;
  for (let page = 1; page <= 10; page++) {
    const list = api(`repos/${repository}/releases?per_page=100&page=${page}`);
    const match = list.find(r => r.tag_name === tag);
    if (match) return match;
    if (list.length < 100) break;
  }
  return null;
}
async function immutableRelease(tag, paths, source, latest, notes) {
  let release = findRelease(tag);
  if (release && !release.draft) {
    if (latest) {
      if (!release.body?.includes(`source_revision: ${source}`)) throw new Error('Market source mismatch');
      for (const path of paths) {
        const name = path.split(/[\\/]/).pop();
        const existing = release.assets.find(a => a.name === name);
        if (!existing || hash(assetBytes(existing)) !== hash(await readFile(path))) throw new Error(`Immutable market differs: ${tag}`);
      }
      // A prior attempt may have published assets before updating the latest pointer.
      execute('gh', ['release', 'edit', tag, '--repo', repository, '--latest=true']);
    }
    return release;
  }
  if (release && !release.body?.includes(`source_revision: ${source}`)) throw new Error(`Refusing to modify a draft from another revision: ${tag}`);
  const notesFile = join(output, `${hash(Buffer.from(tag)).slice(0, 12)}-notes.md`);
  await writeFile(notesFile, `${notes}\n\nsource_revision: ${source}\n`);
  if (!release) {
    execute('gh', ['release', 'create', tag, '--repo', repository, '--draft', '--target', source, '--title', tag, '--notes-file', notesFile]);
    // A new draft can take a few seconds to appear in the release list.
    for (let attempt = 0; attempt < 10 && !release; attempt++) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000);
      release = findRelease(tag);
    }
    if (!release) throw new Error(`Draft release not visible after create: ${tag}`);
  }
  for (const path of paths) {
    const name = path.split(/[\\/]/).pop();
    const existing = release.assets.find(a => a.name === name);
    if (existing) {
      if (hash(assetBytes(existing)) !== hash(await readFile(path))) throw new Error(`Draft asset differs; refusing overwrite: ${name}`);
    } else { execute('gh', ['release', 'upload', tag, path, '--repo', repository]); }
  }
  execute('gh', ['release', 'edit', tag, '--repo', repository, '--draft=false', `--latest=${latest}`]);
  return api(`repos/${repository}/releases/tags/${encodeURIComponent(tag)}`);
}
try {
  if (!['validate', 'package', 'publish'].includes(mode)) throw new Error('Usage: node scripts/market.mjs validate|package|publish');
  const { validateRepository } = await import(pathToFileURL(join(sdk, 'sdk', 'validate.mjs')).href);
  const manifests = await validateRepository(root);
  const apiVersion = (await readFile(join(root, 'sdk-api-version.txt'), 'utf8')).trim();
  if(apiVersion !== '1') throw new Error('Unsupported SDK API version');
  console.log(`Validated ${manifests.length} declarative plugins; no Rust compilation`);
  if (mode !== 'validate') {
    await mkdir(output, { recursive: true });
    const revision = gitRevision(root), sdkRevision = gitRevision(sdk);
    if(mode === 'publish' && (!revision || !sdkRevision)) throw new Error('Publishing requires real commits in both plugin and SDK checkouts');
    let previous = { plugins: [] };
    if(mode === 'publish') {
      const repo = api(`repos/${repository}`);
      if(repo.id !== repositoryId) throw new Error('Repository identity mismatch');
      const latest = api(`repos/${repository}/releases/latest`, true);
      if(latest?.tag_name.startsWith('market/')) previous = assetJson(latest, 'plugin-market.json');
      else if(latest) throw new Error('Latest release is not a market snapshot; fix latest designation before publishing');
    }
    const plugins = [];
    for (const { manifest: m, bytes } of manifests) {
      const old = previous.plugins.find(p => p.id === m.id);
      if(old && compare(m.version, old.version) < 0) throw new Error(`Version downgrade: ${m.id}`);
      if(old && compare(m.version, old.version) === 0) {
        if(old.sha256 !== hash(bytes)) console.warn(`::warning::${m.id}: source changed without version bump; reusing immutable published asset`);
        const release = api(`repos/${repository}/releases/tags/${encodeURIComponent(old.release_tag)}`);
        const catalog = assetJson(release, `${m.id}-catalog.json`).plugin;
        const asset = release.assets.find(a => a.id === old.asset_id);
        if (release.draft || !asset || asset.name !== old.asset_name || asset.size !== old.size || catalog.id !== old.id || catalog.version !== old.version || catalog.sha256 !== old.sha256 || hash(assetBytes(asset)) !== old.sha256) throw new Error(`Previous immutable entry failed integrity: ${m.id}`);
        plugins.push(old); continue;
      }
      const asset = `${m.id}-${m.version}.mew-plugin.json`;
      const path = join(output, asset);
      await writeFile(path, bytes);
      const entry = { id:m.id, name:m.name, description:m.description || '', version:m.version, api_version:m.api_version, platform:'universal', sha256:hash(bytes), size:bytes.length, asset_name:asset, release_tag:`${m.id}/v${m.version}`, source_revision:revision, sdk_revision:sdkRevision };
      const catalog = { schema_version:1, repository_id:repositoryId, plugin:entry };
      const catalogPath = join(output, `${m.id}-catalog.json`);
      const checksumPath = join(output, `${asset}.sha256`);
      await writeFile(catalogPath, JSON.stringify(catalog, null, 2) + '\n');
      await writeFile(checksumPath, `${entry.sha256}  ${asset}\n`);
      if(mode === 'publish') {
        const release = await immutableRelease(entry.release_tag, [path, catalogPath, checksumPath], revision, false, `${m.name} ${m.version}`);
        const published = assetJson(release, `${m.id}-catalog.json`).plugin;
        const actual = release.assets.find(a => a.name === published.asset_name);
        if(!actual || actual.size !== published.size || published.id !== m.id || published.version !== m.version || published.release_tag !== entry.release_tag || !/^[a-f0-9]{40}$/.test(published.source_revision) || !/^[a-f0-9]{40}$/.test(published.sdk_revision) || hash(assetBytes(actual)) !== published.sha256) throw new Error(`Published catalog integrity check failed: ${m.id}`);
        plugins.push({ ...published, asset_id:actual.id, download_url:actual.browser_download_url });
      } else { plugins.push(entry); }
    }
    const market = { schema_version:2, repository_id:repositoryId, revision, sdk_revision:sdkRevision, plugins };
    const path = join(output, 'plugin-market.json');
    await writeFile(path, JSON.stringify(market, null, 2) + '\n');
    if(mode === 'publish') {
      await immutableRelease(`market/${revision}`, [path], revision, true, 'Complete MewZich plugin market snapshot');
      console.log(`Published market/${revision}; plugin releases remain immutable`);
    } else { console.log(`Packaged ${plugins.length} plugins at ${output}; no release created`); }
  }
} catch(error) { console.error(error.message); process.exitCode = 1; }
