import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => {
  const lib = mode === 'lib'                 // npm run build:lib — сборка библиотеки
  const electron = !!process.env.ELECTRON
  const capacitor = !!process.env.CAPACITOR    // сборка для Electron: без service worker
  return {
    base: './',
    plugins: [
      react(),
      // PWA относится к хосту (мобильный кладовщик), не к библиотеке
      !lib && !electron && !capacitor && VitePWA({
        registerType: 'autoUpdate',
        manifest: {
          name: '1С Smart Warehouse', short_name: 'Smart WH', lang: 'ru',
          start_url: './', display: 'standalone', background_color: '#F3F5F4', theme_color: '#0B5D3B',
          icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
        },
      }),
    ],
    build: lib ? {
      outDir: 'dist-lib',
      lib: { entry: 'src/module/index.ts', formats: ['es'], fileName: 'smart-warehouse' },
      rollupOptions: { external: ['react', 'react-dom', 'react/jsx-runtime'] },
    } : undefined,
  }
})
