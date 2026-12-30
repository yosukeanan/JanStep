import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../../src/engine');
const FORBIDDEN =
  /\b(react|react-dom|zustand|window|document|localStorage|setTimeout|setInterval|Math\.random|Date\.now)\b/;

/** AGENTS.md §3.1: エンジンはUI・ブラウザAPI・非決定的APIに依存しない */
describe('エンジンの純粋性', () => {
  const files = readdirSync(ROOT, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
  it.each(files)('%s', (file) => {
    const code = readFileSync(join(ROOT, file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(FORBIDDEN);
    for (const [, spec] of code.matchAll(/from\s+['"]([^'"]+)['"]/g)) expect(spec).toMatch(/^\.\//);
  });
});
