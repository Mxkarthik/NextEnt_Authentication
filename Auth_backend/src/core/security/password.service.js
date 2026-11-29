
import bcrypt from "bcrypt";

import {
    AppError
} from "../errors/AppError.js";

const MIN_PASSWORD_LENGTH = 15;
const MAX_PASSWORD_BYTES = 72;

const MIN_COST = 10;
const MAX_COST = 14;

const HASH_PATTERN =
    /^\$2[ab]\$(10|11|12|13|14)\$[./A-Za-z0-9]{53}$/;


function isSupportedHash(hash) {

    return (
        typeof hash === "string" &&
        hash.length === 60 &&
        HASH_PATTERN.test(hash)
    );
}


function isValidPasswordInput(password) {

    return (
        typeof password === "string" &&
        password.length > 0 &&
        password.isWellFormed() &&
        !password.includes("\0") &&
        Buffer.byteLength(password, "utf8")
            <= MAX_PASSWORD_BYTES
    );
}


export function createPasswordService(config) {

    const cost = config.BCRYPT_COST;

    if (
        !Number.isInteger(cost) ||
        cost < MIN_COST ||
        cost > MAX_COST
    ) {

        throw new Error(
            "Invalid bcrypt cost configuration"
        );
    }


    function validatePassword(password) {

        if (!isValidPasswordInput(password)) {

            throw new AppError(
                400,
                "INVALID_PASSWORD",
                "Password must be valid text and not exceed 72 UTF-8 bytes"
            );
        }

        if (
            [...password].length <
            MIN_PASSWORD_LENGTH
        ) {

            throw new AppError(
                400,
                "WEAK_PASSWORD",
                "Password must contain at least 15 characters"
            );
        }
    }


    async function hashPassword(password) {

        validatePassword(password);

        return bcrypt.hash(password, cost);
    }


    async function verifyPassword(password, hash) {

        if (
            !isValidPasswordInput(password) ||
            !isSupportedHash(hash)
        ) {
            return false;
        }

        return bcrypt.compare(password, hash);
    }


    function needsRehash(hash) {

        if (!isSupportedHash(hash)) {

            throw new Error(
                "Unsupported password hash"
            );
        }

        return bcrypt.getRounds(hash) < cost;
    }


    return Object.freeze({
        validatePassword,
        hashPassword,
        verifyPassword,
        needsRehash
    });
}
