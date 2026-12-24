// Controle op slordigheden in de losse scripts. Uitvoeren: npm run lint
// index.html valt hier nog buiten: het script daarin wordt pas gecontroleerd als het in losse bestanden staat.
'use strict';
const js = require('@eslint/js');
const globals = require('globals');

const rules = {
  ...js.configs.recommended.rules,
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
  'no-empty': ['error', { allowEmptyCatch: true }]
};

module.exports = [
  { ignores: ['node_modules/', '_worker_site/', '.wrangler/'] },
  {
    files: ['tests/**/*.js', 'apps-script/test.js', 'apps-script/build.js', 'cloudflare/build.js', 'cloudflare/check.js', 'eslint.config.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'commonjs', globals: { ...globals.node } },
    rules
  },
  {
    // In de tests draait een deel van de code in de browser (page.evaluate) en gebruikt daar de functies van de pagina zelf.
    files: ['tests/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: { 'no-undef': 'off' }
  },
  {
    files: ['cloudflare/worker.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.serviceworker } },
    rules
  },
  {
    // Apps Script: alle functies zijn globaal en worden door Google of vanuit de editor aangeroepen.
    // Gecontroleerd wordt het samengevoegde Code.gs: de losse bestanden in src/ kennen elkaars functies niet.
    files: ['apps-script/Code.gs'],
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: 'script',
      globals: {
        CacheService: 'readonly', ContentService: 'readonly', DocumentApp: 'readonly', Drive: 'readonly', DriveApp: 'readonly',
        LockService: 'readonly', Logger: 'readonly', PropertiesService: 'readonly', ScriptApp: 'readonly', Session: 'readonly',
        UrlFetchApp: 'readonly', Utilities: 'readonly', console: 'readonly'
      }
    },
    // De drie stijlregels staan uit zolang de code gelijk moet blijven aan wat live staat; aanzetten bij de eerstvolgende inhoudelijke wijziging.
    rules: { ...rules, 'no-unused-vars': 'off', 'preserve-caught-error': 'off', 'no-useless-assignment': 'off', 'no-useless-escape': 'off' }
  }
];
