/** Compares runtime module edges after erasing TypeScript, without loading the compiler at startup. */
export async function rendererModuleSignature(
  source: string,
  filename: string
): Promise<string | undefined> {
  const [{ default: ts }, lexer] = await Promise.all([
    import('typescript-api'),
    import('es-module-lexer')
  ])
  const result = ts.transpileModule(source, {
    fileName: filename,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.React,
      verbatimModuleSyntax: true,
      removeComments: true
    }
  })
  if (
    result.diagnostics?.some((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)
  ) {
    return undefined
  }
  await lexer.init
  const [imports, exports] = lexer.parse(result.outputText)
  return JSON.stringify([
    imports
      .filter((entry) => entry.d !== -2)
      .map((entry) => {
        const start = entry.d === -1 ? entry.s - 1 : entry.s
        const end = entry.d === -1 ? entry.e + 1 : entry.e
        return entry.n === undefined
          ? result.outputText.slice(entry.ss, entry.se)
          : result.outputText.slice(entry.ss, start) +
              JSON.stringify(entry.n) +
              result.outputText.slice(end, entry.se)
      })
      .sort(),
    exports.map((entry) => [entry.n, entry.ln]).sort()
  ])
}
