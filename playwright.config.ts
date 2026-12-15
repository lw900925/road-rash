import { defineConfig } from '@playwright/test'
const webkit=process.env.WEBKIT==='1'
export default defineConfig({
  testDir: 'e2e', workers: 1, timeout: 60_000,
  use: { baseURL: 'http://127.0.0.1:5189', trace: 'retain-on-failure',
    ...(webkit ? {browserName:'webkit' as const} :
      {channel:'chrome',launchOptions:{args:['--enable-unsafe-swiftshader']}}) },
  webServer: {command:'npm run dev -- --port 5189 --strictPort', url:'http://127.0.0.1:5189', reuseExistingServer:false}
})
