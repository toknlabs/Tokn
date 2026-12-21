// The few Node APIs the worker and the tests use, declared here so the typecheck needs no
// node_modules in this folder: Orca refuses to install or load a plugin folder that holds one
// (its .bin symlinks are not allowed in plugin content). Add to this when the code needs more.
declare module 'node:os' {
  export function hostname(): string
}

declare module 'node:fs' {
  export function readFileSync(path: URL | string, encoding: 'utf8'): string
}

declare const process: { readonly platform: string }
