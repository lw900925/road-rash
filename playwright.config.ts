import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'e2e', workers: 1, timeout: 60_000,
  use: { baseURL: 'http://127.0.0.1:5189', channel: 'chrome', trace: 'retain-on-failure',
    launchOptions: {args: ['--enable-unsafe-swiftshader']} },
  webServer: {command:'npm run dev -- --port 5189 --strictPort', url:'http://127.0.0.1:5189', reuseExistingServer:false}
})
