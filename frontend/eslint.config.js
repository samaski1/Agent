import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import unusedImports from 'eslint-plugin-unused-imports'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [js.configs.recommended, reactRefresh.configs.vite],
    plugins: { 'react-hooks': reactHooks, 'unused-imports': unusedImports },
    rules: {
      "react-refresh/only-export-components": ["error", { allowConstantExport: true, allowExportNames: ["useDialog","useApp","useToast","useWorkspaceData","buttonVariants","badgeVariants","selectProjects","selectTasks","selectRisks","selectEscalations","selectUsers","selectDailyPlanItems","selectNotifications","selectDependencies","selectActivityFeed","selectBudgetData","selectMeetings","selectChangeRequests","selectAssumptions","selectIssues","selectDocuments","selectContracts","selectKnowledgeBase","selectAuditLog"] }],
      'unused-imports/no-unused-imports': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'no-unused-vars': ['error', { varsIgnorePattern: '^React$', argsIgnorePattern: '^_', caughtErrors: 'none' }],
    },
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
  { files: ['tests/test-*.js', '*.config.js'], languageOptions: { globals: globals.node } },
  // Keep the user-requested login page byte-for-byte in its existing implementation.
  // These four unused legacy bindings do not alter its behavior or styling.
  { files: ['src/pages/Login.jsx'], rules: {
    'unused-imports/no-unused-imports': 'off',
    'no-unused-vars': ['error', { varsIgnorePattern: '^(React|KeyRound|ChevronRight|activeSetupLink)$', caughtErrors: 'none' }],
  } },
])
