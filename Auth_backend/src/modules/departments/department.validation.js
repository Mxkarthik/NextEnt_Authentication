import { z } from "zod";
import { AppError } from "../../core/errors/AppError.js";

const createSchema = z.strictObject({
    name: z.string().trim().min(2).max(100),
    code: z.string().trim().min(2).max(20).regex(/^[A-Za-z0-9_-]+$/).toUpperCase(),
    description: z.string().trim().max(500).optional()
});

const updateSchema = createSchema.extend({ isActive: z.boolean() })
    .partial()
    .refine(fields => Object.keys(fields).length > 0);

const positiveInteger = z.string()
    .regex(/^[1-9][0-9]{0,15}$/)
    .transform(Number)
    .pipe(z.int().min(1));

const listSchema = z.strictObject({
    page: positiveInteger.default(1),
    limit: positiveInteger.pipe(z.int().max(100)).default(20),
    isActive: z.enum(["true", "false"]).transform(value => value === "true").optional()
}).refine(({ page, limit }) => Number.isSafeInteger((page - 1) * limit));

const idSchema = z.string().length(24).regex(/^[a-fA-F0-9]+$/);

function validate(schema, input, code, message) {
    const result = schema.safeParse(input);
    if (!result.success) {
        throw new AppError(400, code, message);
    }
    return result.data;
}

export function validateDepartmentCreate(body) {
    return validate(createSchema, body, "INVALID_DEPARTMENT_INPUT", "Invalid department fields");
}

export function validateDepartmentUpdate(body) {
    return validate(updateSchema, body, "INVALID_DEPARTMENT_INPUT", "Invalid department fields");
}

export function validateDepartmentList(query) {
    return validate(listSchema, query, "INVALID_DEPARTMENT_QUERY", "Invalid department filters or pagination");
}

export function validateDepartmentId(id) {
    return validate(idSchema, id, "INVALID_DEPARTMENT_ID", "Invalid department ID");
}
