/* eslint-disable @typescript-eslint/no-explicit-any */
// esprima 4 and escodegen 2 ship no types; these are the two calls the panel makes.
declare module 'esprima' {
  const esprima: { parse(code: string, options?: Record<string, unknown>): any };
  export default esprima;
}

declare module 'escodegen' {
  const escodegen: { generate(ast: unknown, options?: Record<string, unknown>): string };
  export default escodegen;
}
