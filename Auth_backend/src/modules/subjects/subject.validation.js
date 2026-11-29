import { z } from "zod";
import { AppError } from "../../core/errors/AppError.js";

const objectId = z.string().length(24).regex(/^[a-fA-F0-9]+$/).toLowerCase();
const details = z.strictObject({
    name: z.string().trim().min(2).max(100),
    code: z.string().trim().min(2).max(20).regex(/^[A-Za-z0-9_-]+$/).toUpperCase(),
    description: z.string().trim().max(500).optional()
});
const positiveInteger = z.string().regex(/^[1-9][0-9]{0,15}$/)
    .transform(Number).pipe(z.int().min(1));

export const subjectSchemas = Object.freeze({
    create: details.extend({ departmentId: objectId, facultyId: objectId.nullable().default(null) }),
    update: details.extend({ isActive: z.boolean() }).partial()
        .refine(fields => Object.values(fields).some(value => value !== undefined)),
    faculty: z.strictObject({ facultyId: objectId.nullable() }),
    list: z.strictObject({
        page: positiveInteger.default(1),
        limit: positiveInteger.pipe(z.int().max(100)).default(20),
        departmentId: objectId.optional(),
        facultyId: objectId.optional(),
        isActive: z.enum(["true", "false"]).transform(value => value === "true").optional(),
        search: z.string().trim().min(1).max(100)
            .refine(value => value.isWellFormed() && !value.includes("\0")).optional()
    }).refine(({ page, limit }) => Number.isSafeInteger((page - 1) * limit))
});

export function invalidSubjectId() {
    return new AppError(400, "INVALID_SUBJECT_ID", "Invalid subject ID");
}

export function validateSubjectId(value) {
    const result = objectId.safeParse(value);
    if (!result.success) {
        throw invalidSubjectId();
    }
    return result.data;
}

export function validateSubjectInput(schema, input) {
    const result = schema.safeParse(input);
    if (!result.success) {
        throw new AppError(400, "INVALID_SUBJECT_INPUT", "Invalid subject request");
    }
    return result.data;
}
