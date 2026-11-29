import { z } from "zod";
import { AppError } from "../../core/errors/AppError.js";
import { ROLES, ROLE_VALUES } from "../../core/security/roles.js";
import { emailSchema } from "../auth/auth.validation.js";

export const MANAGED_ROLES = Object.freeze([ROLES.FACULTY, ROLES.STUDENT]);

const objectId = z.string().length(24).regex(/^[a-fA-F0-9]+$/).toLowerCase();
const profile = z.strictObject({
    fullName: z.string().trim().min(2).max(100),
    email: emailSchema,
    departmentId: objectId
});
const role = z.enum(MANAGED_ROLES);
const positiveInteger = z.string().regex(/^[1-9][0-9]{0,15}$/)
    .transform(Number).pipe(z.int().min(1));

export const userSchemas = Object.freeze({
    create: profile.extend({ password: z.string(), role }),
    profile: profile.partial().refine(fields =>
        Object.values(fields).some(value => value !== undefined)
    ),
    role: z.strictObject({ role }),
    status: z.strictObject({ isActive: z.boolean() }),
    list: z.strictObject({
        page: positiveInteger.default(1),
        limit: positiveInteger.pipe(z.int().max(100)).default(20),
        role: z.enum(ROLE_VALUES).optional(),
        departmentId: objectId.optional(),
        isActive: z.enum(["true", "false"]).transform(value => value === "true").optional(),
        search: z.string().trim().min(1).max(100)
            .refine(value => value.isWellFormed() && !value.includes("\0")).optional()
    }).refine(({ page, limit }) => Number.isSafeInteger((page - 1) * limit))
});

export function validateUserInput(schema, input) {
    const result = schema.safeParse(input);
    if (!result.success) {
        throw new AppError(400, "INVALID_USER_INPUT", "Invalid user management request");
    }
    return result.data;
}

export function validateUserId(value) {
    const result = objectId.safeParse(value);
    if (!result.success) {
        throw new AppError(400, "INVALID_USER_ID", "Invalid user ID");
    }
    return result.data;
}
