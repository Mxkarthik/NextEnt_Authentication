import { z } from "zod";
import { AppError } from "../../core/errors/AppError.js";

export const ATTENDANCE_STATUSES = Object.freeze(["PRESENT", "ABSENT"]);

export function isAcademicDate(value) {
    if (typeof value !== "string" || value.length !== 10 ||
        !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) || value.startsWith("0000")) {
        return false;
    }
    const parsed = new Date(value + "T00:00:00.000Z");
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const collegeCalendar = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Kolkata", calendar: "iso8601", numberingSystem: "latn",
    year: "numeric", month: "2-digit", day: "2-digit"
});

export function collegeDateAt(instant) {
    const parts = Object.fromEntries(collegeCalendar.formatToParts(instant)
        .map(({ type, value }) => [type, value]));
    return [parts.year.padStart(4, "0"), parts.month, parts.day].join("-");
}

const objectId = z.string().length(24).regex(/^[a-fA-F0-9]+$/).toLowerCase();
const academicDate = z.string().refine(isAcademicDate);
const status = z.enum(ATTENDANCE_STATUSES);
const positiveInteger = z.string().regex(/^[1-9][0-9]{0,15}$/)
    .transform(Number).pipe(z.int().min(1));

export const attendanceSchemas = Object.freeze({
    create: z.strictObject({ studentId: objectId, subjectId: objectId, date: academicDate, status }),
    correction: z.strictObject({ status }),
    list: z.strictObject({
        page: positiveInteger.default(1),
        limit: positiveInteger.pipe(z.int().max(100)).default(20),
        studentId: objectId.optional(),
        subjectId: objectId.optional(),
        date: academicDate.optional(),
        fromDate: academicDate.optional(),
        toDate: academicDate.optional(),
        status: status.optional()
    }).refine(({ page, limit, date, fromDate, toDate }) =>
        Number.isSafeInteger((page - 1) * limit) &&
        !(date && (fromDate || toDate)) &&
        !(fromDate && toDate && fromDate > toDate)
    )
});

export function invalidAttendanceId() {
    return new AppError(400, "INVALID_ATTENDANCE_ID", "Invalid attendance ID");
}

export function validateAttendanceId(value) {
    const result = objectId.safeParse(value);
    if (!result.success) {
        throw invalidAttendanceId();
    }
    return result.data;
}

export function validateAttendanceInput(schema, input) {
    const result = schema.safeParse(input);
    if (!result.success) {
        throw new AppError(400, "INVALID_ATTENDANCE_INPUT", "Invalid attendance request");
    }
    return result.data;
}
