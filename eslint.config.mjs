import tseslint from "typescript-eslint";
import a11y from "eslint-plugin-jsx-a11y";
export default [
  {
    ignores: [
      "dist/**",
      "node_modules/**",
      "src/api/generated/**",
      "src/features/integration/gateway-schema.d.ts",
      "public/**",
      "**/._*",
    ],
  },
  {
    files: ["src/pages/platform/**/*.tsx", "src/components/platform/**/*.tsx", "src/pages/prototype/**/*.{ts,tsx}", "src/pages/integration/**/*.{ts,tsx}", "src/features/integration/**/*.ts", "src/features/gateway/**/*.{ts,tsx}", "src/pages/gateway/**/*.{ts,tsx}"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: { "jsx-a11y": a11y },
    rules: { ...a11y.configs.recommended.rules },
  },
];
