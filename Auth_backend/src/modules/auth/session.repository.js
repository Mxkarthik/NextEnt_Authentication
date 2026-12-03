
import mongoose from "mongoose";
import { SESSION_REVOCATION_REASONS } from "../../core/security/session.constants.js";

export function createSessionRepository(Session) {

    function allocateId() {

        return new mongoose.Types.ObjectId()
            .toHexString();
    }


    async function create({

        sessionId,

        userId,

        authVersion,

        currentTokenHash,

        expiresAt

    }) {

        await Session.create({

            _id: sessionId,

            userId,

            authVersion,

            currentTokenHash,

            usedTokenHashes: [],

            expiresAt,

            revokedAt: null,

            revokedReason: null
        });
    }


    async function findForAuthentication(sessionId) {
        return Session.findById(sessionId)
            .select("userId authVersion expiresAt revokedAt -_id")
            .lean()
            .exec();
    }

    async function revoke(sessionId , userId)
    {
        return Session.updateOne(
            {
                _id: sessionId,
                userId,
                revokedAt: null
            },
            {
                $set: { 
                    revokedAt: new Date(),
                    revokedReason: SESSION_REVOCATION_REASONS.LOGOUT
                }
            },
            {
                runValidators : true
            }
        ).exec();
    }

    return Object.freeze({

        allocateId,
        create,
        findForAuthentication,
        revoke
    });
}
