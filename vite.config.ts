import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // 相対パスにしておくことで、任意のサブディレクトリへの静的配信でも動作する
  base: './',
  plugins: [react(), tailwindcss()],
});
