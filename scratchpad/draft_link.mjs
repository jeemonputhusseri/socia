// Turns a reel draft (docs/drafts/<name>.json) into a link that opens it in Socia, or a link from the owner back into the file.
//   node scratchpad/draft_link.mjs docs/drafts/good-morning-2027.json [http://localhost:5173]
//   node scratchpad/draft_link.mjs --read link.txt docs/drafts/good-morning-2027.json
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const SITE = 'https://socia-jp.netlify.app';
const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
try {
  const { ReelDraft, draftFromLink, draftLink } = await vite.ssrLoadModule('/src/reelDraft.ts');
  const args = process.argv.slice(2);
  if (args[0] === '--read') {
    const draft = await draftFromLink(await readFile(args[1], 'utf8'));
    if (!draft) throw new Error('No draft in that link.');
    await writeFile(args[2], JSON.stringify(draft, null, 1) + '\n');
    console.log(`Written to ${args[2]}`);
  } else {
    console.log(await draftLink(ReelDraft.parse(JSON.parse(await readFile(args[0], 'utf8'))), args[1] ?? SITE));
  }
} finally {
  await vite.close();
}
