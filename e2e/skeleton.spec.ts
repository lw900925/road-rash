import {expect,test} from '@playwright/test'
test('浏览器启动与推进',async({page})=>{
  await page.goto('/')
  await expect(page.locator('p')).toHaveText(/步号 [1-9]/)
  await expect(page.locator('canvas')).toBeVisible()
})
