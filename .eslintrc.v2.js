/**
 * ESLint Configuration for V2 API
 *
 * This is a STRICTER configuration that only applies to src/v2/**
 * V1 code is NOT affected by these rules.
 *
 * Enforced via:
 * - Pre-commit hook (Husky + lint-staged)
 * - npm run lint:v2
 */
module.exports = {
  parser: "@typescript-eslint/parser",
  parserOptions: {
    project: "tsconfig.json",
    tsconfigRootDir: __dirname,
    sourceType: "module",
  },
  plugins: ["@typescript-eslint/eslint-plugin"],
  extends: [
    "plugin:@typescript-eslint/recommended",
    "plugin:prettier/recommended",
  ],
  root: true,
  env: {
    node: true,
    jest: true,
  },
  ignorePatterns: [".eslintrc.js", ".eslintrc.v2.js", "dist/", "node_modules/"],

  rules: {
    // ============================================
    // STRICT RULES FOR V2 (More strict than V1)
    // ============================================

    // TypeScript Strict Rules
    "@typescript-eslint/no-explicit-any": "error",
    "@typescript-eslint/explicit-function-return-type": [
      "warn",
      {
        allowExpressions: true,
        allowTypedFunctionExpressions: true,
        allowHigherOrderFunctions: true,
      },
    ],
    "@typescript-eslint/explicit-module-boundary-types": "warn",
    "@typescript-eslint/no-unused-vars": [
      "error",
      {
        argsIgnorePattern: "^_",
        varsIgnorePattern: "^_",
      },
    ],
    "@typescript-eslint/no-floating-promises": "error",
    "@typescript-eslint/await-thenable": "error",
    "@typescript-eslint/no-misused-promises": "error",

    // Naming Conventions
    "@typescript-eslint/naming-convention": [
      "warn",
      // Interfaces should start with 'I' or end with common suffixes
      {
        selector: "interface",
        format: ["PascalCase"],
      },
      // Type aliases in PascalCase
      {
        selector: "typeAlias",
        format: ["PascalCase"],
      },
      // Classes in PascalCase
      {
        selector: "class",
        format: ["PascalCase"],
      },
      // Enums in PascalCase
      {
        selector: "enum",
        format: ["PascalCase"],
      },
      // Variables and functions in camelCase
      {
        selector: "variable",
        format: ["camelCase", "UPPER_CASE", "PascalCase"],
      },
      {
        selector: "function",
        format: ["camelCase", "PascalCase"],
      },
    ],

    // Code Quality
    "no-console": ["warn", { allow: ["warn", "error"] }],
    "no-debugger": "error",
    "no-duplicate-imports": "error",
    "no-unused-expressions": "error",
    "prefer-const": "error",
    "no-var": "error",

    // Async/Await Best Practices
    "require-await": "off", // Disabled in favor of @typescript-eslint version
    "@typescript-eslint/require-await": "warn",
    "no-return-await": "off",
    "@typescript-eslint/return-await": ["error", "in-try-catch"],

    // Import Rules
    "sort-imports": [
      "warn",
      {
        ignoreCase: true,
        ignoreDeclarationSort: true,
        ignoreMemberSort: false,
      },
    ],

    // Prettier Integration (formatting)
    "prettier/prettier": [
      "error",
      {
        singleQuote: true,
        trailingComma: "all",
        printWidth: 100,
        tabWidth: 2,
        semi: true,
      },
    ],
  },

  overrides: [
    // Less strict for test files
    {
      files: ["**/*.spec.ts", "**/*.test.ts"],
      rules: {
        "@typescript-eslint/no-explicit-any": "off",
        "@typescript-eslint/explicit-function-return-type": "off",
        "no-console": "off",
      },
    },
    // DTOs can have explicit any for decorators
    {
      files: ["**/dto/**/*.ts"],
      rules: {
        "@typescript-eslint/no-explicit-any": "off",
      },
    },
  ],
};
