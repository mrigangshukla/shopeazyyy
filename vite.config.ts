import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { netlifyFunctions } from './scripts/vite-functions.ts'

export default defineConfig(({ command, mode }) => {
  // Local API functions read server-side settings (DATABASE_URL etc.) from .env / .env.local.
  // These go into the Node process only; browser code still sees only VITE_* variables.
  if (command === 'serve') Object.assign(process.env, loadEnv(mode, process.cwd(), ''))
  return { plugins: [react(), tailwindcss(), netlifyFunctions()] }
})
