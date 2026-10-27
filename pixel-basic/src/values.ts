import type { NumericValue, RuntimeValue } from "./runtime";

export function is_numeric(value: RuntimeValue): value is NumericValue {
  return value.type === "i32" || value.type === "f32";
}

export function make_numeric(value: number, type: "i32" | "f32"): RuntimeValue {
  return type === "i32"
    ? { type, value: Math.trunc(value) | 0 }
    : { type, value: Math.fround(value) };
}

export function assignment_value(
  next: RuntimeValue,
  declaredType: RuntimeValue["type"],
): RuntimeValue | null {
  if (declaredType === "any") return next;
  if (declaredType === next.type) {
    if (next.type === "f32") return make_numeric(next.value, "f32");
    if (next.type === "i32") return make_numeric(next.value, "i32");
    return next;
  }
  if (declaredType === "f32" && next.type === "i32") {
    return make_numeric(next.value, "f32");
  }
  return null;
}

export function stringify_value(value: RuntimeValue): string | null {
  switch (value.type) {
    case "string":
      return value.value;
    case "bool":
      return value.value ? "TRUE" : "FALSE";
    case "i32":
    case "f32":
      return String(value.value);
    default:
      return null;
  }
}

export type ValueOperation = { value: RuntimeValue } | { error: string };

export function evaluate_binary_operator(
  operator: string,
  left: RuntimeValue,
  right: RuntimeValue,
): ValueOperation {
  switch (operator) {
    case "+":
      if (left.type === "string" || right.type === "string") {
        const leftString = stringify_value(left);
        const rightString = stringify_value(right);
        return leftString !== null && rightString !== null
          ? { value: { type: "string", value: leftString + rightString } }
          : { error: "String concatenation only supports strings, numbers, and booleans." };
      }
      if (!is_numeric(left) || !is_numeric(right)) {
        return { error: "Operator '+' requires two numbers or two strings." };
      }
      return {
        value: make_numeric(
          left.value + right.value,
          left.type === "f32" || right.type === "f32" ? "f32" : "i32",
        ),
      };
    case "-":
    case "*":
    case "/":
    case "%": {
      if (!is_numeric(left) || !is_numeric(right)) {
        return { error: `Operator '${operator}' requires numbers.` };
      }
      const value =
        operator === "-" ? left.value - right.value :
        operator === "*" ? left.value * right.value :
        operator === "/" ? left.value / right.value :
        left.value % right.value;
      const type = operator === "/"
        ? "f32"
        : left.type === "f32" || right.type === "f32" ? "f32" : "i32";
      return { value: make_numeric(value, type) };
    }
    case "==":
    case "!=": {
      const equal = left.type === right.type
        ? left.value === right.value
        : is_numeric(left) && is_numeric(right) && left.value === right.value;
      return { value: { type: "bool", value: operator === "==" ? equal : !equal } };
    }
    case "<":
    case "<=":
    case ">":
    case ">=": {
      if (!is_numeric(left) || !is_numeric(right)) {
        return { error: `Operator '${operator}' requires numbers.` };
      }
      const value =
        operator === "<" ? left.value < right.value :
        operator === "<=" ? left.value <= right.value :
        operator === ">" ? left.value > right.value :
        left.value >= right.value;
      return { value: { type: "bool", value } };
    }
    case "AND":
    case "OR": {
      if (left.type !== "bool" || right.type !== "bool") {
        return { error: `Operator '${operator}' requires booleans.` };
      }
      return {
        value: {
          type: "bool",
          value: operator === "AND" ? left.value && right.value : left.value || right.value,
        },
      };
    }
    case "&":
    case "|":
    case "^": {
      if (left.type !== "i32" || right.type !== "i32") {
        return { error: `Bitwise operator '${operator}' requires i32 values.` };
      }
      const value = operator === "&"
        ? left.value & right.value
        : operator === "|" ? left.value | right.value : left.value ^ right.value;
      return { value: { type: "i32", value } };
    }
    default:
      return { error: `Unknown operator: '${operator}'` };
  }
}
