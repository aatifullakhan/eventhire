import { Response } from "express";

export class ValidationError extends Error {
  fields: Record<string, string>;
  constructor(fields: Record<string, string>) {
    super("validation_error");
    this.fields = fields;
  }
}

type Rule = {
  required?: boolean;
  type?: "string" | "number";
  maxLength?: number;
  minLength?: number;
  min?: number;
  max?: number;
  oneOf?: readonly string[];
};

/**
 * Validates a plain object against a small rule set and either returns the
 * cleaned values or throws ValidationError with one message per bad field.
 */
export function validateBody<T extends Record<string, unknown>>(
  body: any,
  rules: Record<keyof T, Rule>
): T {
  const errors: Record<string, string> = {};
  const out: any = {};

  for (const key of Object.keys(rules) as (keyof T)[]) {
    const rule = rules[key];
    let value = body?.[key as string];

    if (value === undefined || value === null || value === "") {
      if (rule.required) {
        errors[key as string] = "required";
        continue;
      }
      out[key] = undefined;
      continue;
    }

    if (rule.type === "number") {
      const n = typeof value === "number" ? value : Number(value);
      if (Number.isNaN(n)) {
        errors[key as string] = "must_be_a_number";
        continue;
      }
      if (rule.min !== undefined && n < rule.min) {
        errors[key as string] = `must_be_at_least_${rule.min}`;
        continue;
      }
      if (rule.max !== undefined && n > rule.max) {
        errors[key as string] = `must_be_at_most_${rule.max}`;
        continue;
      }
      value = n;
    } else {
      value = String(value).trim();
      if (rule.minLength && value.length < rule.minLength) {
        errors[key as string] = `must_be_at_least_${rule.minLength}_characters`;
        continue;
      }
      if (rule.maxLength && value.length > rule.maxLength) {
        errors[key as string] = `must_be_under_${rule.maxLength}_characters`;
        continue;
      }
      if (rule.oneOf && !rule.oneOf.includes(value)) {
        errors[key as string] = `must_be_one_of_${rule.oneOf.join("_")}`;
        continue;
      }
    }

    out[key] = value;
  }

  if (Object.keys(errors).length > 0) {
    throw new ValidationError(errors);
  }
  return out as T;
}

export function sendValidationError(res: Response, err: ValidationError) {
  res.status(400).json({ error: "invalid_body", fields: err.fields });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function isValidEmail(email: string) {
  return typeof email === "string" && EMAIL_RE.test(email) && email.length <= 254;
}

export interface Pagination {
  limit: number;
  offset: number;
}

/** Reads ?limit=&offset= from a query object, clamped to sane bounds. */
export function parsePagination(query: any, defaultLimit = 20, maxLimit = 100): Pagination {
  let limit = Number(query?.limit);
  let offset = Number(query?.offset);
  if (!Number.isFinite(limit) || limit <= 0) limit = defaultLimit;
  if (limit > maxLimit) limit = maxLimit;
  if (!Number.isFinite(offset) || offset < 0) offset = 0;
  return { limit: Math.floor(limit), offset: Math.floor(offset) };
}
