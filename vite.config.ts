import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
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
  // Keeps the JSON-LD block as it is, just without spaces
  processScripts: ['application/ld+json'],
};

const svgo = (svg: string) => optimize(svg, SVGO).data;

async function* walk(dir: string): AsyncGenerator<string> {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, e.name);
    if (e.isDirectory()) yield* walk(path);
    else yield path;
  }
}

const minifyAll = (): Plugin => {
  let outDir = 'dist';
  return {
    name: 'minify-all',
    apply: 'build',
    enforce: 'pre',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    // SVGs imported as text, such as the header logo
    async load(id) {
      if (!id.endsWith('.svg?raw')) return;
      const svg = await readFile(id.slice(0, -'?raw'.length), 'utf8');
      return `export default ${JSON.stringify(svgo(svg))}`;
    },
    transformIndexHtml: {
      order: 'post',
      handler: (html) => minifyHtml(html, HTML),
    },
    // Files copied from public/
    async closeBundle() {
      for await (const file of walk(outDir)) {
        if (file.endsWith('.svg')) {
          await writeFile(file, svgo(await readFile(file, 'utf8')));
        } else if (file.endsWith('sw.js')) {
          const { code } = await minifyJs(await readFile(file, 'utf8'));
          if (code) await writeFile(file, code);
        } else if (file.endsWith('.html') && !file.endsWith(join(outDir, 'index.html'))) {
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
