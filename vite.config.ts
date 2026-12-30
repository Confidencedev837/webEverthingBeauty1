import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(() => {
  return {
    root: '.',
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: process.env.FIGMA ? true : ['.trycloudflare.com'],
      proxy: {
        '/api/eb': {
          target: 'https://oldcuvmiwnvrtypnxwou.supabase.co',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api\/eb/, ''),
        },
      },
    },
    plugins: [react()],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom', 'react-router-dom'],
            'motion-vendor': ['framer-motion', 'lenis'],
            'supabase-vendor': ['@supabase/supabase-js'],
            'icons-vendor': ['lucide-react'],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      }
    }
  };
});
