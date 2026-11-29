export function createManagedUserController(service) {
    function respond(req, res, data, status = 200) {
        return res.status(status).json({ success: true, data, requestId: req.id });
    }

    async function create(req, res) {
        return respond(req, res, { user: await service.create(req.body) }, 201);
    }

    async function list(req, res) {
        return respond(req, res, await service.list(req.query));
    }

    async function get(req, res) {
        return respond(req, res, { user: await service.get(req.params.id) });
    }

    async function updateProfile(req, res) {
        return respond(req, res, { user: await service.updateProfile(req.params.id, req.body) });
    }

    async function changeRole(req, res) {
        return respond(req, res, { user: await service.changeRole(req.params.id, req.body) });
    }

    async function changeStatus(req, res) {
        return respond(req, res, { user: await service.changeStatus(req.params.id, req.body) });
    }

    return Object.freeze({ create, list, get, updateProfile, changeRole, changeStatus });
}
