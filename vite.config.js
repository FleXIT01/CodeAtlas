import { defineConfig } from 'vite';

// base './' sorgt dafür, dass die App auch unter einem Unterpfad (z. B. GitHub Pages) funktioniert.
// host: true macht den Dev-/Preview-Server im lokalen Netz erreichbar,
// damit das Handy im selben WLAN die App unter http://<PC-IP>:5173 öffnen kann.
export default defineConfig({
  base: './',
  server: { host: true },
  preview: { host: true },
});
