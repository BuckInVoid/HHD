// Controle op slordigheden in de losse scripts. Uitvoeren: npm run lint
// Van het dashboard wordt het script in index.html gecontroleerd: de losse bestanden in dashboard/ts/ zijn TypeScript, die controleert npm run check:types.
'use strict';
const js = require('@eslint/js');
const globals = require('globals');

const rules = {
  ...js.configs.recommended.rules,
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
  'no-empty': ['error', { allowEmptyCatch: true }]
};

// Haalt het script uit index.html; lege regels ervoor, zodat de regelnummers in meldingen kloppen.
const pageScript = {
  preprocess: (html) => {
    const [, before, code] = html.match(/^([\s\S]*<script>)([\s\S]*)<\/script>/);
    return [before.replace(/[^\n]/g, '') + code];
  },
  postprocess: (messages) => messages.flat()
};

module.exports = [
  { ignores: ['node_modules/', '_worker_site/', '.wrangler/'] },
  {
    files: ['tests/**/*.js', 'apps-script/test.js', 'apps-script/build.js', 'cloudflare/build.js', 'dashboard/build.js', 'scripts/*.js', 'cloudflare/check.js', 'cloudflare/oude-deuren.js', 'eslint.config.js'],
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
    files: ['cloudflare/worker.js', 'cloudflare/inlogscherm.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.serviceworker } },
    rules
  },
  {
    files: ['index.html'],
    processor: pageScript,
    languageOptions: { ecmaVersion: 2024, sourceType: 'script', globals: { ...globals.browser } },
    rules: { ...rules, 'no-unused-expressions': 'off' }
  },
  {
    // Apps Script: alle functies zijn globaal en worden door Google of vanuit de editor aangeroepen.
    // Gecontroleerd wordt het samengevoegde Code.gs: de losse bestanden in src/ zijn TypeScript.
    files: ['apps-script/Code.gs'],
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: 'script',
      globals: {
        CacheService: 'readonly', ContentService: 'readonly', DocumentApp: 'readonly', DriveApp: 'readonly',
        LockService: 'readonly', Logger: 'readonly', PropertiesService: 'readonly', ScriptApp: 'readonly', Session: 'readonly',
        Utilities: 'readonly', console: 'readonly'
      }
    },
    // De drie stijlregels staan uit zolang de code gelijk moet blijven aan wat live staat; aanzetten bij de eerstvolgende inhoudelijke wijziging.
    rules: { ...rules, 'no-unused-vars': 'off', 'preserve-caught-error': 'off', 'no-useless-assignment': 'off', 'no-useless-escape': 'off' }
  }
];
