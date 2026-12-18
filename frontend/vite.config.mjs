import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const frontendRoot = path.dirname(fileURLToPath(import.meta.url));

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
