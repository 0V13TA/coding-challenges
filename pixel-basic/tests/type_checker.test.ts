import assert from "node:assert/strict";
import test from "node:test";
import { check_program } from "../src/type_checker.ts";
import { tokenize } from "../src/tokenizer.ts";
import { create_environment } from "../src/runtime.ts";
import {
  assignment_value,
  evaluate_binary_operator,
  make_numeric,
} from "../src/values.ts";
import type { ASTNode, Program } from "../src/ast_types";

const location = { line: 1, column: 1 };

function number(value: number, numeric_type?: "i32" | "f32"): ASTNode {
  return { type: "NumericLiteral", value, numeric_type, ...location };
}

function string(value: string): ASTNode {
  return { type: "StringLiteral", value, ...location };
}

function variable(
  target: string,
  value: ASTNode,
  value_type: string | null = null,
): ASTNode {
  return {
    type: "VariableDeclaration",
    is_constant: false,
    is_export: false,
    target,
    value_type,
    value,
    ...location,
  };
}

function program(...body: ASTNode[]): Program {
  return { type: "Program", body, ...location };
}

test("allows explicit f32 widening and typed numeric operations", () => {
  const diagnostics = check_program(program(
    variable("position", number(10), "f32"),
    {
      type: "Assignment",
      operator: "=",
      target: { type: "Identifier", name: "position", ...location },
      value: {
        type: "BinaryExpression",
        operator: "+",
        left: { type: "Identifier", name: "position", ...location },
        right: number(0.5),
        ...location,
      },
      ...location,
    },
  ));

  assert.deepEqual(diagnostics, []);
});

test("promotes inferred integers to f32, but keeps explicit i32 fixed", () => {
  const promoted = check_program(program(
    variable("velocity", number(0)),
    {
      type: "Assignment",
      operator: "=",
      target: { type: "Identifier", name: "velocity", ...location },
      value: number(0.5),
      ...location,
    },
    {
      type: "Assignment",
      operator: "+=",
      target: { type: "Identifier", name: "velocity", ...location },
      value: number(0.25),
      ...location,
    },
  ));
  const fixed = check_program(program(
    variable("count", number(0), "i32"),
    {
      type: "Assignment",
      operator: "=",
      target: { type: "Identifier", name: "count", ...location },
      value: number(0.5),
      ...location,
    },
  ));

  assert.deepEqual(promoted, []);
  assert.match(fixed[0]?.message ?? "", /Expected i32, got f32/);
});

test("stores and promotes inferred runtime binding types", () => {
  const environment = create_environment();
  environment.define("velocity", { type: "i32", value: 0 }, "i32", true);

  assert.equal(environment.isInferred("velocity"), true);
  assert.equal(environment.promoteType("velocity", "f32"), true);
  assert.equal(environment.getType("velocity"), "f32");
  assert.equal(environment.assign("velocity", { type: "f32", value: 0.5 }), true);
  assert.deepEqual(environment.get("velocity"), { type: "f32", value: 0.5 });
});

test("does not promote an outer inferred value through a shadowing fixed binding", () => {
  const parent = create_environment();
  parent.define("value", { type: "i32", value: 1 }, "i32", true);
  const child = create_environment(parent);
  child.define("value", { type: "i32", value: 2 }, "i32", false);

  assert.equal(child.isInferred("value"), false);
  assert.equal(child.promoteType("value", "f32"), false);
  assert.equal(parent.getType("value"), "i32");
  assert.equal(child.getType("value"), "i32");
});

test("rejects assigning a string to a numeric variable", () => {
  const diagnostics = check_program(program(
    variable("count", number(1)),
    {
      type: "Assignment",
      operator: "=",
      target: { type: "Identifier", name: "count", ...location },
      value: string("one"),
      ...location,
    },
  ));

  assert.match(diagnostics[0]?.message ?? "", /Expected i32, got string/);
});

test("validates typed subroutine arguments and return values", () => {
  const subroutine: ASTNode = {
    type: "SubDeclaration",
    name: "twice",
    parameters: [{ name: "value", type: "f32" }],
    return_type: "f32",
    body: [{
      type: "ReturnStatement",
      argument: {
        type: "BinaryExpression",
        operator: "*",
        left: { type: "Identifier", name: "value", ...location },
        right: number(2),
        ...location,
      },
      ...location,
    }],
    is_export: false,
    ...location,
  };
  const call: ASTNode = {
    type: "FunctionCall",
    caller: "twice",
    args: [string("not a number")],
    ...location,
  };

  const diagnostics = check_program(program(subroutine, call));
  assert.match(diagnostics[0]?.message ?? "", /Expected f32, got string/);
});

test("checks typed subroutine return values", () => {
  const diagnostics = check_program(program({
    type: "SubDeclaration",
    name: "wrong_return",
    parameters: [],
    return_type: "i32",
    body: [{
      type: "ReturnStatement",
      argument: string("not an integer"),
      ...location,
    }],
    is_export: false,
    ...location,
  }));

  assert.ok(diagnostics.some((diagnostic) => /Expected i32, got string/.test(diagnostic.message)));
});

test("requires every typed subroutine path to return a value", () => {
  const diagnostics = check_program(program({
    type: "SubDeclaration",
    name: "missing_return",
    parameters: [],
    return_type: "bool",
    body: [{
      type: "IfStatement",
      condition: { type: "BooleanLiteral", value: true, ...location },
      body: [{
        type: "ReturnStatement",
        argument: { type: "BooleanLiteral", value: true, ...location },
        ...location,
      }],
      ...location,
    }],
    is_export: false,
    ...location,
  }));

  assert.ok(diagnostics.some((diagnostic) => /may finish without returning bool/.test(diagnostic.message)));
});

test("rejects non-boolean control-flow conditions and unknown types", () => {
  const diagnostics = check_program(program(
    variable("amount", number(1), "decimal"),
    {
      type: "IfStatement",
      condition: number(1),
      body: [],
      ...location,
    },
  ));

  assert.ok(diagnostics.some((diagnostic) => /Unknown type 'decimal'/.test(diagnostic.message)));
  assert.ok(diagnostics.some((diagnostic) => /Expected bool, got i32/.test(diagnostic.message)));
});

test("rejects arithmetic that would rely on JavaScript coercion", () => {
  const diagnostics = check_program(program({
    type: "BinaryExpression",
    operator: "-",
    left: string("12"),
    right: number(2),
    ...location,
  }));

  assert.match(diagnostics[0]?.message ?? "", /Numeric operator requires numbers/);
});

test("uses signed 32-bit wrapping and IEEE-754 single precision", () => {
  assert.deepEqual(make_numeric(2 ** 31, "i32"), { type: "i32", value: -(2 ** 31) });
  assert.deepEqual(make_numeric(1 / 3, "f32"), {
    type: "f32",
    value: Math.fround(1 / 3),
  });
});

test("preserves decimal notation as f32, including whole-valued floats", () => {
  const { tokens, errors } = tokenize("LET exact_float = 1.0");
  assert.deepEqual(errors, []);
  assert.equal(tokens.find((token) => token.type === "NUMBER")?.value, "1.0");
  assert.deepEqual(check_program(program(variable("exact_float", number(1, "f32")))), []);
});

test("rejects malformed multiple-point numeric literals", () => {
  const { errors } = tokenize("LET invalid := 1.2.3");
  assert.match(errors[0]?.message ?? "", /Malformed numeric literal/);
});

test("division always produces f32 and mixed integer comparisons are numeric", () => {
  const division = evaluate_binary_operator(
    "/",
    { type: "i32", value: 7 },
    { type: "i32", value: 2 },
  );
  const equality = evaluate_binary_operator(
    "==",
    { type: "i32", value: 2 },
    { type: "f32", value: 2 },
  );

  assert.deepEqual(division, { value: { type: "f32", value: 3.5 } });
  assert.deepEqual(equality, { value: { type: "bool", value: true } });
});

test("formats booleans explicitly during BASIC string concatenation", () => {
  assert.deepEqual(
    evaluate_binary_operator(
      "+",
      { type: "string", value: "running: " },
      { type: "bool", value: true },
    ),
    { value: { type: "string", value: "running: TRUE" } },
  );
});

test("supports i32 bitwise operations without JavaScript type coercion", () => {
  assert.deepEqual(
    evaluate_binary_operator(
      "&",
      { type: "i32", value: 0b1100 },
      { type: "i32", value: 0b1010 },
    ),
    { value: { type: "i32", value: 0b1000 } },
  );
  assert.deepEqual(
    check_program(program({
      type: "BinaryExpression",
      operator: "|",
      left: number(1),
      right: number(2),
      ...location,
    })),
    [],
  );
});

test("does not coerce strings to numbers and widens i32 only to f32", () => {
  assert.deepEqual(
    evaluate_binary_operator(
      "-",
      { type: "string", value: "12" },
      { type: "i32", value: 2 },
    ),
    { error: "Operator '-' requires numbers." },
  );
  assert.deepEqual(assignment_value({ type: "i32", value: 4 }, "f32"), {
    type: "f32",
    value: 4,
  });
  assert.equal(assignment_value({ type: "f32", value: 4.5 }, "i32"), null);
  assert.deepEqual(assignment_value({ type: "string", value: "dynamic" }, "any"), {
    type: "string",
    value: "dynamic",
  });
});
