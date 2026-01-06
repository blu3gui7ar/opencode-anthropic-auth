#!/usr/bin/env node

import { build } from 'esbuild';
import { copyFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';

async function buildPlugin() {
  console.log('🔨 Building opencode-anthropic-auth plugin...');

  // Clean dist directory
  if (!existsSync('dist')) {
    await mkdir('dist', { recursive: true });
  }

  try {
    // Bundle the plugin into a single file
    await build({
      entryPoints: ['index.mjs'],
      bundle: true,
      platform: 'node',
      target: 'node20',
      format: 'esm',
      outfile: 'dist/opencode-anthropic-auth.js',
      sourcemap: true,
      minify: false, // Keep readable for debugging
      external: [
        '@opencode-ai/plugin',
        '@opencode-ai/sdk',
        'hono',
      ],
      banner: {
        js: '#!/usr/bin/env node',
      },
      logLevel: 'info',
    });

    // Copy the HTML file
    await mkdir('dist/lib', { recursive: true });

    console.log('✅ Build complete!');
    console.log('📦 Output: dist/opencode-anthropic-auth.js (bundled)');
  } catch (error) {
    console.error('❌ Build failed:', error);
    process.exit(1);
  }
}

buildPlugin();
