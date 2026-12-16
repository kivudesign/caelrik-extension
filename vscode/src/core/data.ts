import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface MethodInfo {
  name: string;
  static: boolean;
  signature: string;
  summary: string;
  params?: Record<string, string>;
  required?: string[];
}

export interface ClassInfo {
  class: string;
  fqcn: string;
  summary: string;
  methods: MethodInfo[];
  docs: string;
}

export interface ComponentInfo extends ClassInfo {
  name: string;
}

export interface JsFunction {
  name: string;
  signature: string;
  summary: string;
}

export interface CaelrikData {
  generatedFrom: { repository: string; ref: string };
  docsBase: string;
  components: ComponentInfo[];
  classes: ClassInfo[];
  theme: { tokens: string[]; modes: string[]; shadows: string[]; removedBases: string[] };
  jsApi: JsFunction[];
}

export type SnippetScope = 'php' | 'blade' | 'twig' | 'js';

export interface Snippet {
  prefix: string;
  scope: SnippetScope;
  description: string;
  uses: string[];
  body: string[];
}

export interface Rule {
  id: string;
  severity: 'error' | 'warning' | 'info';
  scopes: SnippetScope[];
  message: string;
  fix?: { title: string; text: string };
  patterns: string[];
}

export interface Bundle {
  data: CaelrikData;
  snippets: Snippet[];
  rules: Rule[];
  preset: string;
  /** Every class, components first, by short name. */
  byShortName: Map<string, ClassInfo | ComponentInfo>;
}

/** Reads the files shared/build.mjs writes into data/. */
export function loadBundle(dataDir: string): Bundle {
  const read = (file: string) => readFileSync(join(dataDir, file), 'utf8');
  const data = JSON.parse(read('caelrik.json')) as CaelrikData;
  const byShortName = new Map<string, ClassInfo | ComponentInfo>();
  for (const c of [...data.components, ...data.classes]) {
    if (!byShortName.has(c.class)) {
      byShortName.set(c.class, c);
    }
  }

  return {
    data,
    snippets: JSON.parse(read('snippets.json')) as Snippet[],
    rules: (JSON.parse(read('rules.json')) as { rules: Rule[] }).rules,
    preset: read('theme.preset.json'),
    byShortName,
  };
}

export function isComponent(c: ClassInfo | ComponentInfo): c is ComponentInfo {
  return 'name' in c;
}
