import { defineConfig } from 'vitest/config'

// Avaliação com o modelo real: gasta tokens e demora, por isso fica fora do `npm test`.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['evals/**/*.eval.ts'],
    testTimeout: 900_000,
    fileParallelism: false,
  },
})
