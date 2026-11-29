import { z } from "zod";
import { AppError } from "../../core/errors/AppError.js";

const objectId = z.string().length(24).regex(/^[a-fA-F0-9]+$/).toLowerCase();
const positiveInteger = z.string().regex(/^[1-9][0-9]{0,15}$/)
    .transform(Number).pipe(z.int().min(1));
const pagination = z.strictObject({
    page: positiveInteger.default(1),
    limit: positiveInteger.pipe(z.int().max(100)).default(20)
});
const safeOffset = ({ page, limit }) => Number.isSafeInteger((page - 1) * limit);

export const enrollmentSchemas = Object.freeze({
    create: z.strictObject({ studentId: objectId, subjectId: objectId }),
    status: z.strictObject({ isActive: z.boolean() }),
    list: pagination.extend({
        studentId: objectId.optional(),
        subjectId: objectId.optional(),
        isActive: z.enum(["true", "false"]).transform(value => value === "true").optional()
    }).refine(safeOffset),
    roster: pagination.refine(safeOffset)
});

export function invalidEnrollmentId() {
    return new AppError(400, "INVALID_ENROLLMENT_ID", "Invalid enrollment ID");
}

export function validateEnrollmentId(value) {
    const result = objectId.safeParse(value);
    if (!result.success) {
        throw invalidEnrollmentId();
    }
    return result.data;
}

export function validateEnrollmentInput(schema, input) {
    const result = schema.safeParse(input);
    if (!result.success) {
        throw new AppError(400, "INVALID_ENROLLMENT_INPUT", "Invalid enrollment request");
    }
    return result.data;
}
