export function createDepartmentController(service) {
    function respond(req, res, data, status = 200) {
        return res.status(status).json({ success: true, data, requestId: req.id });
    }

    async function create(req, res) {
        const department = await service.create(req.body);
        return respond(req, res, { department }, 201);
    }

    async function list(req, res) {
        return respond(req, res, await service.list(req.query));
    }

    async function get(req, res) {
        const department = await service.get(req.params.id);
        return respond(req, res, { department });
    }

    async function update(req, res) {
        const department = await service.update(req.params.id, req.body);
        return respond(req, res, { department });
    }

    async function deactivate(req, res) {
        const department = await service.deactivate(req.params.id);
        return respond(req, res, { department });
    }

    return Object.freeze({ create, list, get, update, deactivate });
}
