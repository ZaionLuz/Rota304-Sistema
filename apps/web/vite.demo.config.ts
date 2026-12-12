/* Build do modo demo (GitHub Pages): servidor e banco rodam no navegador. Uso: npx vite build -c vite.demo.config.ts */
import { defineConfig, type Plugin } from 'vite';
import path from 'node:path';
import react from '@vitejs/plugin-react';

const d = (f: string) => path.resolve(import.meta.dirname, 'demo', f);
const BASE = process.env.DEMO_BASE ?? './';

const demoResolve = (): Plugin => ({
  name: 'demo-resolve',
  enforce: 'pre',
  async resolveId(source, importer) {
    const map: Record<string, string> = {
      '@prisma/client': d('prisma.ts'), express: d('express.ts'), cors: d('cors.ts'), jsonwebtoken: d('jsonwebtoken.ts'),
      pdfkit: d('pdfkit.ts'), 'socket.io': d('socket-server.ts'), 'socket.io-client': d('socket-client.ts'),
      'node:fs': d('node-fs.ts'), 'node:path': d('node-path.ts'),
    };
    if (map[source]) return map[source];
    if (source === 'react-router-dom' && importer && !importer.endsWith(path.join('demo', 'router.tsx'))) return d('router.tsx');
    return null;
  },
  transform(code, id) {
    if (id.includes('node_modules')) return null;
    if (code.includes('src="/logo.jpg"')) return code.replaceAll('src="/logo.jpg"', 'src={import.meta.env.BASE_URL + "logo.jpg"}');
    return null;
  },
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => html.replace('/src/main.tsx', '/demo/main.tsx'),
  },
});

export default defineConfig({
  base: BASE,
  plugins: [demoResolve(), react()],
  define: { 'process.env': '{}' },
  build: { outDir: 'dist-demo', target: 'es2022', emptyOutDir: true },
});
