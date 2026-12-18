import { defineConfig } from 'vite'
import { audioCredits } from './scripts/credits.ts'

// 核心数学与几何、WebGL 渲染模块独立缓存，业务入口仅引用实际用到的导出。
export default defineConfig({
  plugins: [audioCredits()],
  build: {
    rolldownOptions: {
      input: ['index.html','audio-credits.html'],
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /node_modules[\\/]three[\\/]build[\\/]three\.core\.js$/, priority: 10 },
            { name: 'three', test: /node_modules[\\/]three[\\/]/ }
          ]
        }
      }
    }
  }
})
