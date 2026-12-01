import { defineConfig } from 'vite'

const name = process.env.CODESPACE_NAME
const domain = process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN

export default defineConfig({
  server: {
    port: 5173,
    allowedHosts: name && domain ? [`${name}-5173.${domain}`] : [],
  },
  build: {
    rolldownOptions: {
      output: {
        // A new game build can reuse the same cached engine downloads on a phone.
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[/\\]three[/\\]/ },
            { name: 'rapier', test: /node_modules[/\\]@dimforge[/\\]/ },
          ],
        },
      },
    },
  },
})
