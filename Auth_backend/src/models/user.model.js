
import mongoose from "mongoose";

import {
    ROLES,
    ROLE_VALUES
} from "../core/security/roles.js";

const { Schema } = mongoose;

const userSchema = new Schema({

    fullName: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 100
    },

    email: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
        maxlength: 254,
        match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    },

    passwordHash: {
        type: String,
        required: true,
        select: false,
        match: /^\$2[ab]\$(0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/
    },

    role: {
        type: String,
        required: true,
        enum: ROLE_VALUES
    },

    departmentId: {
        type: Schema.Types.ObjectId,
        ref: "Department",
        default: null,

        required: function () {

            return (
                this.role === ROLES.FACULTY ||
                this.role === ROLES.STUDENT
            );
        }
    },

    isActive: {
        type: Boolean,
        required: true,
        default: true
    },

    authVersion: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
        validate: {
            validator: Number.isSafeInteger,
            message: "Invalid authentication version"
        }
    }

}, {

    collection: "users",

    timestamps: true,

    strict: "throw",

    bufferCommands: false,

    optimisticConcurrency: true,

    toJSON: {

        transform: function (doc, ret) {

            delete ret.passwordHash;
            delete ret.authVersion;
            delete ret.__v;

            return ret;
        }
    }

});

// Database indexes

userSchema.index(
    { email: 1 },
    {
        unique: true,
        name: "unique_user_email"
    }
);

userSchema.index({
    role: 1,
    isActive: 1
});

userSchema.index({
    departmentId: 1,
    role: 1
});

// Connection-specific model factory

export function createUserModel(connection) {

    return connection.models.User ||
        connection.model("User", userSchema);
}
