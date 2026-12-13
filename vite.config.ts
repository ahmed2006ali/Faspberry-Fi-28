import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// One copy of CodeMirror's core, or editors crash with "multiple instances of @codemirror/state"
export default defineConfig({
  plugins: [react()],
  optimizeDeps: { include: ['@uiw/react-codemirror', '@codemirror/state', '@codemirror/view', '@codemirror/language', '@codemirror/lang-cpp', '@lezer/highlight', '@wokwi/elements', '@xterm/xterm', '@xterm/addon-fit'] },
  resolve: { dedupe: ['@codemirror/state', '@codemirror/view', '@codemirror/language', '@lezer/highlight', '@lezer/common'] },
})
