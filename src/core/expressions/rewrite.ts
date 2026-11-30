import processExpression from '../../vendor/bodymovin-expressions/expressions.js';

export interface RewrittenExpression {
  isStatic?: boolean;
  hasFailed?: boolean;
  text?: string;
}

// What the exporter asks for each expression during an export: Bodymovin 5.12.1's own rewriting, so data.json matches 1.0.15's.
export function rewriteExpression(text: string): RewrittenExpression {
  try {
    return processExpression(text) as RewrittenExpression;
  } catch {
    return {};
  }
}
