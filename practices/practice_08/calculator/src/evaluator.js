import { CalculationError } from "./errors.js";
import { complex, add, subtract, multiply, divide } from "./complex.js";

const operations = Object.freeze({ "+": add, "-": subtract, "*": multiply, "/": divide });

export function evaluate(tree) {
  // Iterative postorder keeps long left-associative expressions off the JS call stack.
  const stack = [[tree, false]];
  const values = new Map();
  while (stack.length) {
    const [node, visited] = stack.pop();
    if (!visited) {
      stack.push([node, true]);
      if (node.type === "Binary") stack.push([node.right, false], [node.left, false]);
      else if (node.type === "Unary") stack.push([node.operand, false]);
      else if (node.type === "Group") stack.push([node.expression, false]);
      continue;
    }
    try {
      let value;
      switch (node.type) {
        case "Literal": {
          const coefficient = Number(node.coefficient);
          value = node.kind === "imaginary" ? complex(0, coefficient) : complex(coefficient);
          break;
        }
        case "Group": value = values.get(node.expression); break;
        case "Unary": {
          const operand = values.get(node.operand);
          value = node.operator === "-" ? complex(-operand.re, -operand.im) : operand;
          break;
        }
        case "Binary": value = operations[node.operator](values.get(node.left), values.get(node.right)); break;
        default: throw new TypeError(`Unknown AST node: ${node.type}`);
      }
      values.set(node, value);
    } catch (error) {
      if (error instanceof CalculationError && error.span === null) {
        error.span = error.code === "DIVISION_BY_ZERO" ? node.right.span : node.span;
      }
      throw error;
    }
  }
  return values.get(tree);
}
