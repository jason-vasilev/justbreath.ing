import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig, Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { optimize, Config as SvgoConfig } from 'svgo';
import { minify as minifyHtml, Options as HtmlOptions } from 'html-minifier-terser';
import { minify as minifyJs } from 'terser';

// Vite already minifies the JS and CSS. This plugin shrinks what it leaves:
// SVGs (inlined with ?raw or copied from public/), HTML pages and the
// service worker.

const SVGO: SvgoConfig = {
  multipass: true,
  plugins: [
    {
      name: 'preset-default',
      params: {
        overrides: {
          // Moving the logo's .lo__d rule into a style attribute would beat
          // its reduced-motion rule and drop the class index.css styles
          inlineStyles: false,
        },
      },
    },
  ],
};

const HTML: HtmlOptions = {
  collapseWhitespace: true,
  removeComments: true,
  removeRedundantAttributes: true,
  removeScriptTypeAttributes: true,
  useShortDoctype: true,
  minifyCSS: true,
  minifyJS: true,
  // Also collapses the whitespace in the JSON-LD block
  processScripts: ['application/ld+json'],
};

const svgo = (svg: string) => optimize(svg, SVGO).data;

const sha256 = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
const COUNTER = 'https://justbreath.goatcounter.com';

// Content Security Policy for the built page. Inline code runs only if its
// hash is listed: the theme script in index.html and the <style> of each
// SVG inlined with ?raw, such as the logo. Page views go to GoatCounter;
// keep its script version in step with index.html.
const csp = (html: string, styles: string[]) => {
  // Every inline script, whatever its attributes, except those with a src
  // and JSON-LD, which is data and never runs
  const scripts = [...html.matchAll(/<script([^>]*)>([^]*?)<\/script>/g)]
    .filter(([, attrs]) => !/\ssrc=/.test(attrs) && !attrs.includes('application/ld+json'))
    .map(([, , code]) => sha256(code));
  return [
    "default-src 'self'",
    `script-src 'self' https://gc.zgo.at/count.v5.js ${scripts.join(' ')}`,
    `style-src 'self' ${styles.map(sha256).join(' ')}`,
    `img-src 'self' data: ${COUNTER}`,
    `connect-src 'self' ${COUNTER}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ');
};

async function* walk(dir: string): AsyncGenerator<string> {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, e.name);
    if (e.isDirectory()) yield* walk(path);
    else yield path;
  }
}

const minifyAll = (): Plugin => {
  let outDir = 'dist';
  // <style> texts of the SVGs inlined with ?raw, for the CSP
  const inlineStyles = new Set<string>();
  return {
    name: 'minify-all',
    apply: 'build',
    enforce: 'pre',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    // SVGs imported as text, such as the header logo
    async load(id) {
      if (!id.endsWith('.svg?raw')) return;
      const svg = svgo(await readFile(id.slice(0, -'?raw'.length), 'utf8'));
      // Its <style> is inserted as it is, so the CSP must allow that text
      for (const m of svg.matchAll(/<style>([^]*?)<\/style>/g)) inlineStyles.add(m[1]);
      return `export default ${JSON.stringify(svg)}`;
    },
    transformIndexHtml: {
      order: 'post',
      // Minify, then add the policy, whose hashes must match the final text
      async handler(page) {
        const html = await minifyHtml(page, HTML);
        const meta = `<meta http-equiv="Content-Security-Policy" content="${csp(html, [...inlineStyles])}">`;
        const out = html.replace(/<meta charset=[^>]*>/i, (m) => m + meta);
        if (out === html) throw new Error('index.html: no <meta charset> to put the CSP after');
        return out;
      },
    },
    // Files copied from public/. index.html is done in transformIndexHtml.
    async closeBundle() {
      // Also called after a failed build, when there may be no output
      if (!existsSync(join(outDir, 'index.html'))) return;
      const page = await readFile(join(outDir, 'index.html'), 'utf8');
      for await (const file of walk(outDir)) {
        if (file.endsWith('.svg')) {
          await writeFile(file, svgo(await readFile(file, 'utf8')));
        } else if (file === join(outDir, 'sw.js')) {
          // The page names every hashed asset, so its hash changes with any
          // of them: a new service worker cache for each deploy
          const version = createHash('sha256').update(page).digest('hex').slice(0, 10);
          const before = await readFile(file, 'utf8');
          const src = before.replace('VERSION = "dev"', `VERSION = "${version}"`);
          // Without the stamp every deploy would share one cache that only grows
          if (src === before) throw new Error('public/sw.js: no VERSION = "dev" to stamp');
          const { code } = await minifyJs(src);
          if (code) await writeFile(file, code);
        } else if (file.endsWith('.html') && file !== join(outDir, 'index.html')) {
          await writeFile(file, await minifyHtml(await readFile(file, 'utf8'), HTML));
        }
      }
    },
  };
};

export default defineConfig({
  server: {
    port: 3000,
    host: '0.0.0.0',
  },
  plugins: [preact(), minifyAll()],
});
