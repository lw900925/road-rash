import { defineConfig } from '@playwright/test'
const webkit=process.env.WEBKIT==='1'
const port=Number(process.env.MOTO_TEST_PORT??5189)
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('无效测试端口')
const baseURL='http://127.0.0.1:'+port
export default defineConfig({
  testDir: 'e2e', workers: 1, timeout: 60_000,
  use: { baseURL, trace: 'retain-on-failure',
    ...(webkit ? {browserName:'webkit' as const} :
      {channel:'chrome',launchOptions:{args:['--enable-unsafe-swiftshader']}}) },
  webServer: {command:'npm run dev -- --port '+port+' --strictPort', url:baseURL, reuseExistingServer:false}
})
