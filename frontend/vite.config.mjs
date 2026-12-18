import { cpSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const frontendRoot = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(frontendRoot, 'dist');

function copyStaticDirs() {
  return {
    name: 'copy-classic-js-and-images',
    closeBundle() {
      for (const dirName of ['js', 'images']) {
        const src = path.join(frontendRoot, dirName);
        const dest = path.join(outDir, dirName);
        if (existsSync(src)) {
          cpSync(src, dest, { recursive: true, force: true });
        }
      }
    }
  };
}

function collectHtmlFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'dist' || entry.name === 'node_modules'
        ? []
        : collectHtmlFiles(entryPath);
    }
    return entry.isFile() && path.extname(entry.name).toLowerCase() === '.html'
      ? [entryPath]
      : [];
  });
}

const input = Object.fromEntries(
  collectHtmlFiles(frontendRoot).map((filePath) => [
    path.relative(frontendRoot, filePath).replace(/\\/g, '/').replace(/\.html$/i, ''),
    filePath
  ])
);

export default defineConfig({
  plugins: [copyStaticDirs()],
  server: {
    proxy: {
      '/supabase-proxy': {
        target: 'https://tfwlcpojlaqoguagyefg.supabase.co',
        changeOrigin: true,
        ws: true,
        rewrite: (reqPath) => reqPath.replace(/^\/supabase-proxy/, '')
      }
    }
  },
  build: {
    rollupOptions: { input }
  }
});
