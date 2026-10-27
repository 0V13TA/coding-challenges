import type {
  ASTNode,
  Assignment,
  FunctionCall,
  Program,
  SubDeclaration,
} from "./ast_types";
import type { LexError } from "./tokenizer";
import type { Environment, ValueType } from "./runtime";

export type BasicType = ValueType;

type Binding = {
  type: BasicType;
  constant: boolean;
  inferred: boolean;
};

type FunctionType = {
  parameters: BasicType[];
  returnType: BasicType;
};

const VALID_TYPES = new Set<BasicType>([
  "i32",
  "f32",
  "bool",
  "string",
  "array",
  "dictionary",
  "any",
]);

const BUILTIN_FUNCTIONS: Record<string, FunctionType> = {
  SYNC: { parameters: [], returnType: "any" },
  CREATE_BUFFER: { parameters: ["i32", "i32"], returnType: "i32" },
  BIND_BUFFER: { parameters: ["i32"], returnType: "any" },
  SCREEN: { parameters: ["i32", "i32"], returnType: "any" },
  DRAW_BUFFER: { parameters: ["i32", "i32", "i32", "i32", "i32"], returnType: "any" },
  FREE_BUFFER: { parameters: ["i32"], returnType: "any" },
  FILL_COLOR: { parameters: ["i32", "i32", "i32"], returnType: "any" },
  STROKE_COLOR: { parameters: ["i32", "i32", "i32"], returnType: "any" },
  STROKE_WEIGHT: { parameters: ["f32"], returnType: "any" },
  NO_FILL: { parameters: [], returnType: "any" },
  NO_STROKE: { parameters: [], returnType: "any" },
  CLEAR_SCREEN: { parameters: [], returnType: "any" },
  DRAW_RECT: { parameters: ["f32", "f32", "f32", "f32"], returnType: "any" },
  DRAW_CIRCLE: { parameters: ["f32", "f32", "f32"], returnType: "any" },
  DRAW_LINE: { parameters: ["f32", "f32", "f32", "f32"], returnType: "any" },
  DRAW_TRIANGLE: { parameters: ["f32", "f32", "f32", "f32", "f32", "f32"], returnType: "any" },
  DRAW_IMAGE: { parameters: ["string", "f32", "f32", "f32", "f32"], returnType: "any" },
  SET_FONT: { parameters: ["f32", "string"], returnType: "any" },
  TEXT_ALIGN: { parameters: ["string"], returnType: "any" },
  DRAW_TEXT: { parameters: ["f32", "f32", "string"], returnType: "any" },
  PUSH_MATRIX: { parameters: [], returnType: "any" },
  POP_MATRIX: { parameters: [], returnType: "any" },
  TRANSLATE: { parameters: ["f32", "f32"], returnType: "any" },
  ROTATE: { parameters: ["f32"], returnType: "any" },
  SQRT: { parameters: ["f32"], returnType: "f32" },
  POW: { parameters: ["f32", "f32"], returnType: "f32" },
  ABS: { parameters: ["f32"], returnType: "f32" },
  FLOOR: { parameters: ["f32"], returnType: "i32" },
  CEIL: { parameters: ["f32"], returnType: "i32" },
  SIN: { parameters: ["f32"], returnType: "f32" },
  COS: { parameters: ["f32"], returnType: "f32" },
  TAN: { parameters: ["f32"], returnType: "f32" },
  ATAN2: { parameters: ["f32", "f32"], returnType: "f32" },
  CLAMP: { parameters: ["f32", "f32", "f32"], returnType: "f32" },
  LERP: { parameters: ["f32", "f32", "f32"], returnType: "f32" },
  RND: { parameters: ["f32", "f32"], returnType: "f32" },
  PRINT: { parameters: [], returnType: "any" },
  IS_KEY_DOWN: { parameters: ["string"], returnType: "bool" },
};

function isNumeric(type: BasicType): boolean {
  return type === "i32" || type === "f32";
}

function isStringConvertible(type: BasicType): boolean {
  return type === "string" || type === "bool" || isNumeric(type) || type === "any";
}

function isAssignable(expected: BasicType, actual: BasicType): boolean {
  if (expected === "any" || actual === "any" || expected === actual) return true;
  return expected === "f32" && actual === "i32";
}

export function get_builtin_signature(name: string): FunctionType | undefined {
  return BUILTIN_FUNCTIONS[name];
}

export function is_runtime_type_assignable(
  expected: BasicType,
  actual: BasicType,
): boolean {
  return expected === "any" || expected === actual ||
    (expected === "f32" && actual === "i32");
}

export function isBasicType(value: string): value is BasicType {
  return VALID_TYPES.has(value as BasicType);
}

export function check_program(
  program: Program,
  environment?: Environment,
): LexError[] {
  const errors: LexError[] = [];
  const globals = new Map<string, Binding>();
  const functions = new Map<string, FunctionType>();
  const builtins = new Set(BUILTIN_FUNCTIONS.keys());

  if (environment) {
    for (const [name, value] of environment.values) {
      globals.set(name, { type: value.type, constant: true, inferred: false });
    }
    for (const [name, callable] of environment.functionMap) {
      if (callable.declaration) {
        functions.set(name, {
          parameters: callable.declaration.parameters.map((p) =>
            isBasicType(p.type) ? p.type : "any",
          ),
          returnType: callable.declaration.return_type &&
              isBasicType(callable.declaration.return_type)
            ? callable.declaration.return_type
            : "any",
        });
      } else if (callable.is_native) {
        builtins.add(name);
      }
    }
  }

  for (const [name, signature] of Object.entries(BUILTIN_FUNCTIONS)) {
    functions.set(name, signature);
  }

  for (const node of program.body) {
    if (node.type === "SubDeclaration") {
      validateSignature(node);
      functions.set(node.name, {
        parameters: node.parameters.map((parameter) =>
          isBasicType(parameter.type) ? parameter.type : "any",
        ),
        returnType: node.return_type && isBasicType(node.return_type)
          ? node.return_type
          : "any",
      });
    }
  }

  const checkStatements = (
    statements: ASTNode[],
    scope: Map<string, Binding>,
    expectedReturn: BasicType = "any",
  ): void => {
    for (const node of statements) checkStatement(node, scope, expectedReturn);
  };

  const lookup = (scope: Map<string, Binding>, name: string): Binding | undefined =>
    scope.get(name) ?? globals.get(name);

  const checkExpression = (
    node: ASTNode,
    scope: Map<string, Binding>,
  ): BasicType => {
    switch (node.type) {
      case "NumericLiteral":
        return node.numeric_type ?? (Number.isInteger(node.value) ? "i32" : "f32");
      case "StringLiteral":
        return "string";
      case "BooleanLiteral":
        return "bool";
      case "Identifier": {
        const binding = lookup(scope, node.name);
        if (!binding) {
          report(`Undefined variable '${node.name}'.`, node);
          return "any";
        }
        return binding.type;
      }
      case "ArrayLiteral":
        for (const element of node.elements) checkExpression(element, scope);
        return "array";
      case "DictionaryLiteral":
        for (const property of node.properties) {
          checkExpression(property.value, scope);
        }
        return "dictionary";
      case "IndexExpression": {
        const objectType = checkExpression(node.object, scope);
        const indexType = checkExpression(node.index, scope);
        if (objectType === "array" && indexType !== "i32" && indexType !== "any") {
          report(`Array indexes must be i32, not ${indexType}.`, node.index);
        } else if (
          objectType === "dictionary" &&
          indexType !== "string" &&
          indexType !== "any"
        ) {
          report(`Dictionary keys must be strings, not ${indexType}.`, node.index);
        } else if (objectType !== "array" && objectType !== "dictionary" && objectType !== "any") {
          report(`Cannot index a ${objectType} value.`, node.object);
        }
        return "any";
      }
      case "UnaryExpression": {
        const argumentType = checkExpression(node.argument, scope);
        if (node.operator === "-") {
          if (!isNumeric(argumentType) && argumentType !== "any") {
            report(`Unary '-' requires a number, not ${argumentType}.`, node);
          }
          return argumentType;
        }
        if (node.operator === "NOT") {
          requireType("bool", argumentType, node);
          return "bool";
        }
        if (node.operator === "~") {
          requireType("i32", argumentType, node);
          return "i32";
        }
        report(`Unsupported unary operator '${node.operator}'.`, node);
        return "any";
      }
      case "BinaryExpression": {
        const left = checkExpression(node.left, scope);
        const right = checkExpression(node.right, scope);
        switch (node.operator) {
          case "+":
            if (left === "string" || right === "string") {
              if (!isStringConvertible(left)) {
                report(`String concatenation cannot combine string and ${left}.`, node.left);
              }
              if (!isStringConvertible(right)) {
                report(`String concatenation cannot combine string and ${right}.`, node.right);
              }
              return "string";
            }
            return numericResult(left, right, node);
          case "-":
          case "*":
          case "%":
            return numericResult(left, right, node);
          case "/":
            numericResult(left, right, node);
            return "f32";
          case "<":
          case "<=":
          case ">":
          case ">=":
            numericResult(left, right, node);
            return "bool";
          case "==":
          case "!=":
            if (
              left !== "any" &&
              right !== "any" &&
              left !== right &&
              !(isNumeric(left) && isNumeric(right))
            ) {
              report(`Cannot compare ${left} with ${right}.`, node);
            }
            return "bool";
          case "AND":
          case "OR":
            requireType("bool", left, node.left);
            requireType("bool", right, node.right);
            return "bool";
          case "&":
          case "|":
          case "^":
            requireType("i32", left, node.left);
            requireType("i32", right, node.right);
            return "i32";
          default:
            report(`Unsupported operator '${node.operator}'.`, node);
            return "any";
        }
      }
      case "FunctionCall":
        return checkCall(node, scope);
      case "Program":
        checkStatements(node.body, scope);
        return "any";
      case "VariableDeclaration":
      case "Assignment":
      case "IfStatement":
      case "WhileStatement":
      case "SwitchStatement":
      case "BreakStatement":
      case "ContinueStatement":
      case "ReturnStatement":
      case "SubDeclaration":
      case "ImportStatement":
        checkStatement(node, scope);
        return "any";
    }
  };

  const checkCall = (
    node: FunctionCall,
    scope: Map<string, Binding>,
  ): BasicType => {
    const signature = functions.get(node.caller);
    if (!signature && !builtins.has(node.caller)) {
      report(`Undefined function '${node.caller}'.`, node);
      for (const arg of node.args) checkExpression(arg, scope);
      return "any";
    }

    if (node.caller === "PRINT") {
      for (const arg of node.args) checkExpression(arg, scope);
      return "any";
    }
    if (!signature) {
      for (const arg of node.args) checkExpression(arg, scope);
      return "any";
    }

    if (node.args.length !== signature.parameters.length) {
      report(
        `Function ${node.caller} expects ${signature.parameters.length} arguments, but got ${node.args.length}.`,
        node,
      );
    }
    node.args.forEach((arg, index) => {
      const actual = checkExpression(arg, scope);
      const expected = signature.parameters[index];
      if (expected) requireType(expected, actual, arg);
    });
    return signature.returnType;
  };

  const checkStatement = (
    node: ASTNode,
    scope: Map<string, Binding>,
    expectedReturn: BasicType = "any",
  ): void => {
    switch (node.type) {
      case "VariableDeclaration": {
        const inferred = checkExpression(node.value, scope);
        const type = node.value_type ?? inferred;
        if (node.value_type && !isBasicType(node.value_type)) {
          report(`Unknown type '${node.value_type}'.`, node);
        } else {
          requireType(type, inferred, node.value);
        }
        if (scope.has(node.target)) {
          report(`'${node.target}' is already declared in this scope.`, node);
        } else {
          scope.set(node.target, {
            type: isBasicType(type) ? type : "any",
            constant: node.is_constant,
            inferred: node.value_type === null,
          });
        }
        return;
      }
      case "Assignment":
        checkAssignment(node, scope);
        return;
      case "IfStatement":
        requireType("bool", checkExpression(node.condition, scope), node.condition);
        checkStatements(node.body, scope, expectedReturn);
        if (node.alternate) {
          if (Array.isArray(node.alternate)) {
            checkStatements(node.alternate, scope, expectedReturn);
          } else {
            checkStatement(node.alternate, scope, expectedReturn);
          }
        }
        return;
      case "WhileStatement":
        requireType("bool", checkExpression(node.condition, scope), node.condition);
        checkStatements(node.body, scope, expectedReturn);
        return;
      case "SwitchStatement": {
        const switchType = checkExpression(node.discriminant, scope);
        for (const item of node.cases) {
          const caseType = checkExpression(item.value, scope);
          if (
            switchType !== "any" &&
            caseType !== "any" &&
            switchType !== caseType &&
            !(isNumeric(switchType) && isNumeric(caseType))
          ) report(`CASE type ${caseType} does not match SWITCH type ${switchType}.`, item.value);
          checkStatements(item.body, scope, expectedReturn);
        }
        if (node.default_case) checkStatements(node.default_case, scope, expectedReturn);
        return;
      }
      case "ReturnStatement":
        if (node.argument) {
          const actual = checkExpression(node.argument, scope);
          if (expectedReturn !== "any") requireType(expectedReturn, actual, node.argument);
        } else if (expectedReturn !== "any") {
          report(`Expected a ${expectedReturn} return value.`, node);
        }
        return;
      case "SubDeclaration": {
        const functionScope = new Map<string, Binding>();
        for (const parameter of node.parameters) {
          if (!isBasicType(parameter.type)) {
            report(`Unknown parameter type '${parameter.type}'.`, node);
          }
          functionScope.set(parameter.name, {
            type: isBasicType(parameter.type) ? parameter.type : "any",
            constant: false,
            inferred: false,
          });
        }
        const returnType = node.return_type && isBasicType(node.return_type)
          ? node.return_type
          : "any";
        if (returnType !== "any" && !alwaysReturns(node.body)) {
          report(`SUB '${node.name}' may finish without returning ${returnType}.`, node);
        }
        checkStatements(node.body, functionScope, returnType);
        return;
      }
      case "FunctionCall":
        checkCall(node, scope);
        return;
      case "Program":
        checkStatements(node.body, scope, expectedReturn);
        return;
      case "ImportStatement":
      case "BreakStatement":
      case "ContinueStatement":
        return;
      default:
        checkExpression(node, scope);
    }
  };

  const checkAssignment = (
    node: Assignment,
    scope: Map<string, Binding>,
  ): void => {
    const targetType = checkExpression(node.target, scope);
    const valueType = checkExpression(node.value, scope);

    if (node.target.type === "Identifier") {
      const binding = lookup(scope, node.target.name);
      if (!binding) {
        report(`Cannot assign to undefined variable '${node.target.name}'.`, node);
        return;
      }
      if (binding.constant) {
        report(`Cannot assign to constant '${node.target.name}'.`, node);
        return;
      }
      if (node.operator === "=") {
        if (canPromote(binding, valueType)) {
          binding.type = "f32";
        } else {
          requireType(binding.type, valueType, node.value);
        }
      } else {
        const result = node.operator === "/="
          ? (numericResult(targetType, valueType, node), "f32" as const)
          : numericResult(targetType, valueType, node);
        if (canPromote(binding, result)) {
          binding.type = "f32";
        } else {
          requireType(binding.type, result, node);
        }
      }
      return;
    }

    if (node.target.type === "IndexExpression") {
      if (node.operator !== "=") numericResult(targetType, valueType, node);
      return;
    }
    report("Invalid assignment target.", node);
  };

  function validateSignature(node: SubDeclaration): void {
    for (const parameter of node.parameters) {
      if (!isBasicType(parameter.type)) {
        report(`Unknown parameter type '${parameter.type}'.`, node);
      }
    }
    if (node.return_type && !isBasicType(node.return_type)) {
      report(`Unknown return type '${node.return_type}'.`, node);
    }
  }

  function numericResult(left: BasicType, right: BasicType, node: ASTNode): BasicType {
    if ((!isNumeric(left) && left !== "any") || (!isNumeric(right) && right !== "any")) {
      report(`Numeric operator requires numbers, not ${left} and ${right}.`, node);
      return "any";
    }
    if (left === "any" || right === "any") return "any";
    return left === "f32" || right === "f32" ? "f32" : "i32";
  }

  function requireType(expected: BasicType, actual: BasicType, node: ASTNode): void {
    if (!isAssignable(expected, actual)) {
      report(`Expected ${expected}, got ${actual}.`, node);
    }
  }

  function canPromote(binding: Binding, valueType: BasicType): boolean {
    return binding.inferred && binding.type === "i32" && valueType === "f32";
  }

  function report(message: string, node: ASTNode): void {
    errors.push({ message, line: node.line, column: node.column });
  }

  function alwaysReturns(statements: ASTNode[]): boolean {
    return statements.some((statement) => {
      if (statement.type === "ReturnStatement") return true;
      if (statement.type === "IfStatement") {
        if (!statement.alternate) return false;
        const bodyReturns = alwaysReturns(statement.body);
        const alternateReturns = Array.isArray(statement.alternate)
          ? alwaysReturns(statement.alternate)
          : alwaysReturns([statement.alternate]);
        return bodyReturns && alternateReturns;
      }
      if (statement.type === "SwitchStatement") {
        return statement.default_case !== undefined &&
          statement.cases.every((item) => alwaysReturns(item.body)) &&
          alwaysReturns(statement.default_case);
      }
      return false;
    });
  }

  checkStatements(program.body, globals);
  return errors;
}
