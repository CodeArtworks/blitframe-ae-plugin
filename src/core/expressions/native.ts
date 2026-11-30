/* eslint-disable @typescript-eslint/no-explicit-any */
import esprima from 'esprima';
import escodegen from 'escodegen';

// Turns an expression the exporter rewrote (bodymovin-expressions) back into the one After Effects had, so an imported layer gets a
// working, readable expression instead of Bodymovin's: $bm_sum(a, b) becomes a + b, $bm_transform.position becomes position, and the
// $bm_rt result variable goes. Exporting it again rewrites it to the same text it came from, which the expression round trip checks.

const OPERATORS: Record<string, string> = { $bm_sum: '+', $bm_sub: '-', $bm_mul: '*', $bm_div: '/', $bm_mod: '%' };

function isResultAssignment(node: any): boolean {
  return node && node.type === 'AssignmentExpression' && node.operator === '=' && node.left.type === 'Identifier' && node.left.name === '$bm_rt';
}

function restore(node: any): any {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map(restore);
  for (const key of Object.keys(node)) {
    if (key !== 'range' && key !== 'loc') node[key] = restore(node[key]);
  }
  if (node.type === 'CallExpression' && node.callee.type === 'Identifier') {
    const name = node.callee.name;
    if (OPERATORS[name] && node.arguments.length === 2) {
      return { type: 'BinaryExpression', operator: OPERATORS[name], left: node.arguments[0], right: node.arguments[1] };
    }
    if (name === '$bm_neg' && node.arguments.length === 1) {
      return { type: 'UnaryExpression', operator: '-', prefix: true, argument: node.arguments[0] };
    }
    if (name === '$bm_isInstanceOfArray' && node.arguments.length === 1) {
      return { type: 'BinaryExpression', operator: 'instanceof', left: node.arguments[0], right: { type: 'Identifier', name: 'Array' } };
    }
  }
  if (node.type === 'MemberExpression' && !node.computed && node.object.type === 'Identifier' && node.object.name === '$bm_transform') {
    return { type: 'Identifier', name: node.property.name };
  }
  if (node.type === 'ExpressionStatement' && isResultAssignment(node.expression)) {
    node.expression = node.expression.right;
  }
  if (node.type === 'SequenceExpression') {
    const last = node.expressions.length - 1;
    if (isResultAssignment(node.expressions[last])) node.expressions[last] = node.expressions[last].right;
  }
  return node;
}

// The native expression, or null when the text is not one the exporter wrote or cannot be read back; the importer then keeps it as it
// is, with its helper functions.
export function toNative(text: unknown): string | null {
  if (typeof text !== 'string' || text.indexOf('$bm_') === -1) return null;
  try {
    const body = text.replace(/^(\s*var \$bm_rt;\s*)+/, '');
    const ast = restore(esprima.parse(body));
    const last = ast.body[ast.body.length - 1];
    if (last && last.type === 'ExpressionStatement' && last.expression.type === 'Identifier' && last.expression.name === '$bm_rt') {
      ast.body.pop();
    }
    let native = escodegen.generate(ast);
    native = native.replace(/([.'"])_name([\s'";.)\]])/g, '$1name$2');
    return native.indexOf('$bm_') === -1 ? native : null;
  } catch {
    return null;
  }
}

// Every expression in a composition sits under an "x" key as text. Returns how many were turned back and how many were left as written.
export function restoreAll(data: any): { restored: number; kept: number } {
  const counts = { restored: 0, kept: 0 };
  const walk = (node: any): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    for (const key of Object.keys(node)) {
      const value = node[key];
      if (key === 'x' && typeof value === 'string' && value.indexOf('$bm_') !== -1) {
        const native = toNative(value);
        if (native === null) {
          counts.kept += 1;
        } else {
          node[key] = native;
          counts.restored += 1;
        }
      } else if (value && typeof value === 'object') {
        walk(value);
      }
    }
  };
  walk(data);
  return counts;
}
