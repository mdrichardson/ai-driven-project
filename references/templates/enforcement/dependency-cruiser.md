# Dependency Cruiser Config Template

For JavaScript/TypeScript projects at Business+ tier.

## .dependency-cruiser.cjs Template

```javascript
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'shared-cannot-import-features',
      severity: 'error',
      comment: 'shared/ must not import from features/ — it is a lower-level layer',
      from: { path: '^{src_dir}/shared/' },
      to: { path: '^{src_dir}/features/' },
    },
    {
      name: 'features-cross-import-must-use-barrel',
      severity: 'error',
      comment: 'Cross-feature imports must go through barrel exports (index.ts). Same-feature deep imports are allowed.',
      from: { path: '^{src_dir}/features/([^/]+)/' },
      to: {
        path: '^{src_dir}/features/([^/]+)/.+',
        pathNot: [
          '^{src_dir}/features/\\1/',
          '^{src_dir}/features/([^/]+)/index\\.ts$',
        ],
      },
      scope: 'module',
    },
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'No circular dependencies allowed',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
  },
};
```

## Placeholders

| Placeholder | Example | Source |
|-------------|---------|--------|
| `{src_dir}` | `src` | From adapter conventions |

## Validation Command

```bash
npx depcruise {src_dir} --config .dependency-cruiser.cjs
```

Add to package.json scripts as `validate:arch`.
