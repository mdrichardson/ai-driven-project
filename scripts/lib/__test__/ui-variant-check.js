const GEN = require('../orchestrator-generator');

const uiCfg = {
  projectName: 'p',
  automation: 'auto',
  professionalism: 'business',
  framework: 'android-kotlin',
  detectedTools: { packageManager: 'npm' },
};
const uiMan = {
  scopes: {
    'ui-compose': { paths: ['shared/ui/'] },
    'data-kotlin': { paths: ['shared/data/'] },
    tester: { paths: [] },
  },
};

const out = GEN.generateOrchestrator(uiCfg, uiMan, '/shadow');
const inl = GEN.generateInlineRules(uiCfg, uiMan);

const checks = [
  ['DESIGN.md path present', out.includes('Design: `/shadow/docs/DESIGN.md`')],
  ['Design Snippet header mentioned', out.includes('`## Design Snippet`')],
  ['boot cache mentions DESIGN', out.includes('DESIGN.md,')],
  ['step 6 has Design Snippet line', out.indexOf('Design Snippet (ui-compose only)') > 0],
  ['inline starts with sentinel', inl.startsWith('<!-- aidp-orchestrator-start -->')],
  ['inline ends with sentinel', inl.endsWith('<!-- aidp-orchestrator-end -->')],
  ['inline mentions ## Constitution Rules', inl.includes('`## Constitution Rules`')],
  ['inline mentions Design Snippet for UI', inl.includes('Design Snippet')],
  ['isStale round-trip on UI variant', !GEN.isStale(out, uiCfg)],
];

let pass = 0;
let fail = 0;
for (const [name, ok] of checks) {
  console.log((ok ? '  ok  ' : '  FAIL') + name);
  if (ok) pass++; else fail++;
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
