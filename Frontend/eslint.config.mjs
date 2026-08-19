import nextConfig from 'eslint-config-next';

const config = [
  ...nextConfig,
  {
    // public/** holds vendored third-party bundles (the landing page's
    // dc-runtime.js and the React UMD builds). Linting build output we did
    // not author is noise — it produced 4 of the pre-migration baseline's
    // errors. See MIGRATION_LOG.md decision D-004.
    ignores: ['.next/**', 'node_modules/**', 'public/**'],
  },
];

export default config;
