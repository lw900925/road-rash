import { defineConfig } from 'vite'

// 核心数学与几何、WebGL 渲染模块独立缓存，业务入口仅引用实际用到的导出。
export default defineConfig({
  build: {
    rolldownOptions: {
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
