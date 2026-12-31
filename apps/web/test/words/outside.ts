import ts from 'typescript';

const attributes = new Set(['aria-label', 'placeholder', 'title', 'alt']);

export function checkFile(path: string, code: string) {
  const issues: string[] = [];
  const name = path.replaceAll('\\', '/');
  if (name.startsWith('words/') || /(^|[/.])draft\.tsx$/.test(name)) return issues;
  const file = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

  // Follow the values a reader sees, excluding conditions, translation keys and CSS names.
  function rendered(node: ts.Node) {
    if (ts.isJsxText(node) || ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
      if (/\p{L}/u.test(node.text)) {
        const at = file.getLineAndCharacterOfPosition(node.getStart(file));
        issues.push(`${name}:${at.line + 1}:${at.character + 1} ${node.text.trim()}`);
      }
    } else if (ts.isConditionalExpression(node)) {
      rendered(node.whenTrue);
      rendered(node.whenFalse);
    } else if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind;
      if ([ts.SyntaxKind.PlusToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(op)) rendered(node.left);
      rendered(node.right);
    } else if (ts.isJsxExpression(node) || ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)) {
      if (node.expression) rendered(node.expression);
    } else if (ts.isTemplateExpression(node) || ts.isTemplateSpan(node) || ts.isArrayLiteralExpression(node)) {
      ts.forEachChild(node, rendered);
    }
  }

  function visit(node: ts.Node) {
    if (ts.isJsxAttribute(node) && attributes.has(node.name.getText(file)) && node.initializer) rendered(node.initializer);
    if (ts.isJsxText(node) || (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent))) rendered(node);
    ts.forEachChild(node, visit);
  }
  visit(file);
  return issues;
}
