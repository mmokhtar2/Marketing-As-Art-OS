import nextConfig from 'eslint-config-next';

const config = [
  ...nextConfig,
  {
    // public/** holds vendored third-party bundles (the landing page's
    // dc-runtime.js and the React UMD builds). Linting build output we did
    // not author is noise — it produced 4 of the pre-migration baseline's
    // errors. See MIGRATION_LOG.md decision D-004.
    //
    // The two design-export folders are the same category: raw Figma/design
    // exports kept for reference, never imported by the app. They contributed
    // 3 errors (a deprecated ReactDOM.render call and a `module` assignment)
    // for code that never ships.
    ignores: [
      '.next/**',
      'node_modules/**',
      'public/**',
      'final Marketing as Art platform design/**',
      'FINAL UI Marketing as Art platform design/**',
    ],
  },
  {
    rules: {
      // react-hooks/set-state-in-effect — DELIBERATE DOWNGRADE TO WARNING.
      //
      // This rule ships with the React Compiler lint set in React 19 / Next 16.
      // It is a good long-term guideline, but ~33 of its hits in this codebase
      // are the ordinary "fetch on mount, then setState" pattern:
      //
      //     useEffect(() => { fetchLeads(); }, []);
      //
      // That is not a defect. React's own guidance treats data fetching in an
      // effect as legitimate; the rule's real target is derived state that
      // should have been computed during render. Rewriting 33 live data-fetch
      // paths into a different data-loading architecture days before launch
      // would be a large, untested refactor of exactly the code paths that
      // carry revenue — far more risk than the warnings represent.
      //
      // Downgraded, not disabled, so the hits stay visible and countable. The
      // engineering follow-up is to migrate these to a proper data-fetching
      // layer (React Query / RSC loaders) after launch, then restore 'error'.
      //
      // Everything the rule set catches that IS a real defect stays an error:
      // react-hooks/purity, react-hooks/refs, react-hooks/immutability and
      // react-hooks/exhaustive-deps are all untouched. Twelve genuine defects
      // were found and fixed by those rules in this pass — including a
      // Math.random() hydration mismatch in BrandHeader, a ref written during
      // render in /logs, and a "last hour" counter that never decayed.
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
];

export default config;
