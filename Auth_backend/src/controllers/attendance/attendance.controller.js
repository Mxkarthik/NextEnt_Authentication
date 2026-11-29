export function createAttendanceController(service) {
    function respond(req, res, data, status = 200) {
        return res.status(status).json({ success: true, data, requestId: req.id });
    }

    return Object.freeze({
        mark: async (req, res) =>
            respond(req, res, { attendance: await service.mark(req.body, req.auth) }, 201),
        list: async (req, res) => respond(req, res, await service.list(req.query, req.auth)),
        get: async (req, res) =>
            respond(req, res, { attendance: await service.get(req.params.id, req.auth) }),
        correct: async (req, res) =>
            respond(req, res, { attendance: await service.correct(req.params.id, req.body, req.auth) })
    });
}
