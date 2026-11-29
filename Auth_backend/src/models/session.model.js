
import mongoose from "mongoose";

import {
    SESSION_TTL_MS,
    MAX_REFRESH_ROTATIONS,
    TOKEN_HASH_PATTERN,
    SESSION_REVOCATION_REASONS
} from "../core/security/session.constants.js";


const { Schema } = mongoose;


const sessionSchema = new Schema({

    userId: {

        type: Schema.Types.ObjectId,

        ref: "User",

        required: true,

        immutable: true
    },

    authVersion: {

        type: Number,

        required: true,

        immutable: true,

        min: 0,

        validate: {

            validator: Number.isSafeInteger,

            message: "Invalid authentication version"
        }
    },

    currentTokenHash: {

        type: String,

        required: true,

        select: false,

        minlength: 64,

        maxlength: 64,

        match: TOKEN_HASH_PATTERN
    },

    usedTokenHashes: {

        type: [String],

        default: [],

        select: false,

        validate: {

            validator: function (hashes) {

                return (

                    hashes.length <= MAX_REFRESH_ROTATIONS &&

                    hashes.every(hash =>
                        typeof hash === "string" &&
                        hash.length === 64 &&
                        TOKEN_HASH_PATTERN.test(hash)
                    ) &&

                    new Set(hashes).size === hashes.length
                );
            },

            message: "Invalid refresh token history"
        }
    },

    expiresAt: {

        type: Date,

        required: true,

        immutable: true,

        default: () =>
            new Date(Date.now() + SESSION_TTL_MS)
    },

    revokedAt: {

        type: Date,

        default: null
    },

    revokedReason: {

        type: String,

        enum: Object.values(
            SESSION_REVOCATION_REASONS
        ),

        default: null
    }

}, {

    collection: "sessions",

    timestamps: true,

    strict: "throw",

    bufferCommands: false,

    optimisticConcurrency: true,

    toJSON: {

        transform: function (doc, ret) {

            delete ret.currentTokenHash;

            delete ret.usedTokenHashes;

            delete ret.authVersion;

            delete ret.__v;

            return ret;
        }
    }
});


// Document-level consistency validation.

sessionSchema.pre("validate", function () {

    if (
        this.currentTokenHash &&
        this.usedTokenHashes?.includes(
            this.currentTokenHash
        )
    ) {

        this.invalidate(
            "usedTokenHashes",
            "Current token cannot exist in token history"
        );
    }

    if (
        Boolean(this.revokedAt) !==
        Boolean(this.revokedReason)
    ) {

        this.invalidate(
            "revokedReason",
            "Revocation timestamp and reason must be consistent"
        );
    }
});


// Automatic cleanup of expired sessions.

sessionSchema.index({

    expiresAt: 1

}, {

    expireAfterSeconds: 0,

    name: "session_expiration_ttl"
});


// Efficient user session queries.

sessionSchema.index({

    userId: 1,

    revokedAt: 1,

    expiresAt: 1

}, {

    name: "user_active_sessions"
});


export function createSessionModel(connection) {

    return connection.models.Session ||

        connection.model(
            "Session",
            sessionSchema
        );
}
