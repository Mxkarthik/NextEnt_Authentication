import mongoose from "mongoose";
import { ATTENDANCE_STATUSES, isAcademicDate } from "../modules/attendance/attendance.validation.js";

const { Schema } = mongoose;
const attendanceSchema = new Schema({
    studentId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    subjectId: { type: Schema.Types.ObjectId, ref: "Subject", required: true, immutable: true },
    enrollmentId: { type: Schema.Types.ObjectId, ref: "Enrollment", required: true, immutable: true },
    date: { type: String, required: true, immutable: true, validate: isAcademicDate },
    status: { type: String, required: true, enum: ATTENDANCE_STATUSES },
    markedBy: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true }
}, {
    collection: "attendance",
    timestamps: true,
    autoCreate: false,
    strict: "throw",
    bufferCommands: false,
    optimisticConcurrency: true,
    toJSON: {
        transform(doc, ret) {
            delete ret.__v;
            return ret;
        }
    }
});

attendanceSchema.index({ subjectId: 1, studentId: 1, date: 1 }, {
    unique: true, name: "unique_subject_student_attendance_date"
});
attendanceSchema.index({ studentId: 1, date: -1, _id: 1 });
attendanceSchema.index({ subjectId: 1, date: -1, _id: 1 });
attendanceSchema.index({ date: -1, _id: 1 });

export function createAttendanceModel(connection) {
    return connection.models.Attendance || connection.model("Attendance", attendanceSchema);
}
