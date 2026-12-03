import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@uf/core', '@uf/db', '@uf/server', '@uf/stats'],
  // PGlite ships WebAssembly and data files that must load from node_modules.
  serverExternalPackages: ['@electric-sql/pglite'],
};

export default config;
