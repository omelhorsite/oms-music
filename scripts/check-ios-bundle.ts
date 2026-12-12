import { Linter } from "eslint";
import { join } from "node:path";

// Metro can remove an Android-only binding but leave its setter in the
// optimized iOS bundle. In strict mode that write aborts startup. Inspect
// the exported code, since the original TypeScript still has the binding.
export function checkIosBundle(source: string): void {
  const linter = new Linter();
  const errors = linter.verify(source, {
    languageOptions: {
      sourceType: "script",
      // Babel's runtime deliberately tries this global inside a try/catch.
      globals: { regeneratorRuntime: "writable" },
    },
  });
  if (errors.length) throw new Error(errors[0].message);
  const scope = linter.getSourceCode().scopeManager?.globalScope;
  if (!scope) throw new Error("Não foi possível analisar o bundle iOS.");
  for (const ref of scope.through) {
    if (!ref.isWrite()) continue;
    const { name, loc } = ref.identifier;
    throw new Error(`Escrita em variável não declarada no bundle iOS (${loc?.start.line ?? "?"}): ${name}`);
  }
}

if (import.meta.main) {
  const dir = process.argv[2];
  const metadata = JSON.parse(await Bun.file(join(dir, "metadata.json")).text());
  checkIosBundle(await Bun.file(join(dir, metadata.fileMetadata.ios.bundle)).text());
}
