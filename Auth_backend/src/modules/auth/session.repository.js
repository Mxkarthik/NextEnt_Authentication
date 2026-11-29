
import mongoose from "mongoose";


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

    return Object.freeze({

        allocateId,

        create,
        findForAuthentication
    });
}
