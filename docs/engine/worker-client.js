var __classPrivateFieldSet = (this && this.__classPrivateFieldSet) || function (receiver, state, value, kind, f) {
    if (kind === "m") throw new TypeError("Private method is not writable");
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a setter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot write private member to an object whose class did not declare it");
    return (kind === "a" ? f.call(receiver, value) : f ? f.value = value : state.set(receiver, value)), value;
};
var __classPrivateFieldGet = (this && this.__classPrivateFieldGet) || function (receiver, state, kind, f) {
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a getter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot read private member from an object whose class did not declare it");
    return kind === "m" ? f : kind === "a" ? f.call(receiver) : f ? f.value : state.get(receiver);
};
var _LammpsWorkerClient_instances, _LammpsWorkerClient_worker, _LammpsWorkerClient_ownsWorker, _LammpsWorkerClient_onOutput, _LammpsWorkerClient_onError, _LammpsWorkerClient_nextId, _LammpsWorkerClient_pending, _LammpsWorkerClient_latestStep, _LammpsWorkerClient_stepHandler, _LammpsWorkerClient_stopRequested, _LammpsWorkerClient_request, _LammpsWorkerClient_send, _LammpsWorkerClient_onMessage, _LammpsWorkerClient_handleStep;
/**
 * Main-thread proxy for a LammpsClient running inside a Web Worker.
 *
 * Commands are posted to the worker; per-step snapshot data arrives as
 * copied, transferred arrays. The step-data getters (syncParticles,
 * getCurrentStep, …) return the latest snapshot received from the worker
 * rather than reading live wasm memory.
 */
export class LammpsWorkerClient {
    constructor(worker, options = {}, ownsWorker = false) {
        _LammpsWorkerClient_instances.add(this);
        _LammpsWorkerClient_worker.set(this, void 0);
        _LammpsWorkerClient_ownsWorker.set(this, void 0);
        _LammpsWorkerClient_onOutput.set(this, void 0);
        _LammpsWorkerClient_onError.set(this, void 0);
        _LammpsWorkerClient_nextId.set(this, 1);
        _LammpsWorkerClient_pending.set(this, new Map());
        _LammpsWorkerClient_latestStep.set(this, null);
        _LammpsWorkerClient_stepHandler.set(this, null);
        _LammpsWorkerClient_stopRequested.set(this, false);
        __classPrivateFieldSet(this, _LammpsWorkerClient_worker, worker, "f");
        __classPrivateFieldSet(this, _LammpsWorkerClient_ownsWorker, ownsWorker, "f");
        __classPrivateFieldSet(this, _LammpsWorkerClient_onOutput, options.onOutput, "f");
        __classPrivateFieldSet(this, _LammpsWorkerClient_onError, options.onError, "f");
        worker.addEventListener("message", (event) => {
            __classPrivateFieldGet(this, _LammpsWorkerClient_instances, "m", _LammpsWorkerClient_onMessage).call(this, event.data);
        });
    }
    static async create(worker, options = {}, ownsWorker = false) {
        const client = new LammpsWorkerClient(worker, options, ownsWorker);
        await __classPrivateFieldGet(client, _LammpsWorkerClient_instances, "m", _LammpsWorkerClient_request).call(client, {
            type: "init",
            workdir: options.workdir,
            kokkos: options.kokkos,
            variant: options.variant
        });
        return client;
    }
    runCommand(command) {
        __classPrivateFieldGet(this, _LammpsWorkerClient_instances, "m", _LammpsWorkerClient_send).call(this, { type: "runCommand", command });
        return this;
    }
    runScript(script) {
        __classPrivateFieldGet(this, _LammpsWorkerClient_instances, "m", _LammpsWorkerClient_send).call(this, { type: "runScript", script });
        return this;
    }
    async runScriptAsync(script, callback, options = { every: 1 }) {
        __classPrivateFieldSet(this, _LammpsWorkerClient_stepHandler, callback, "f");
        __classPrivateFieldSet(this, _LammpsWorkerClient_stopRequested, false, "f");
        try {
            const result = await __classPrivateFieldGet(this, _LammpsWorkerClient_instances, "m", _LammpsWorkerClient_request).call(this, { type: "runScriptAsync", script, options });
            return result;
        }
        finally {
            __classPrivateFieldSet(this, _LammpsWorkerClient_stepHandler, null, "f");
        }
    }
    /**
     * Requests that the active runScriptAsync stops at its next step
     * callback. The pending runScriptAsync promise resolves with
     * `aborted: true` once the run has unwound inside the worker.
     */
    stopRun() {
        __classPrivateFieldSet(this, _LammpsWorkerClient_stopRequested, true, "f");
        __classPrivateFieldGet(this, _LammpsWorkerClient_instances, "m", _LammpsWorkerClient_send).call(this, { type: "abortRun" });
    }
    advance(steps = 1, options = {}) {
        __classPrivateFieldGet(this, _LammpsWorkerClient_instances, "m", _LammpsWorkerClient_send).call(this, {
            type: "advance",
            steps,
            applyPre: options.applyPre ?? false,
            applyPost: options.applyPost ?? false
        });
        return this;
    }
    writeFile(path, content) {
        __classPrivateFieldGet(this, _LammpsWorkerClient_instances, "m", _LammpsWorkerClient_send).call(this, { type: "writeFile", path, content });
        return this;
    }
    removeFile(path) {
        __classPrivateFieldGet(this, _LammpsWorkerClient_instances, "m", _LammpsWorkerClient_send).call(this, { type: "removeFile", path });
        return this;
    }
    async setAsyncStepFrequency(every, fixId) {
        const result = await __classPrivateFieldGet(this, _LammpsWorkerClient_instances, "m", _LammpsWorkerClient_request).call(this, { type: "setAsyncStepFrequency", every, fixId });
        return result === true;
    }
    /** Latest particle snapshot received from the worker, if any. */
    syncParticles() {
        return __classPrivateFieldGet(this, _LammpsWorkerClient_latestStep, "f")?.particles ?? null;
    }
    /** Latest bond snapshot received from the worker, if any. */
    syncBonds() {
        return __classPrivateFieldGet(this, _LammpsWorkerClient_latestStep, "f")?.bonds ?? null;
    }
    /** Latest simulation box received from the worker, if any. */
    syncBox() {
        return __classPrivateFieldGet(this, _LammpsWorkerClient_latestStep, "f")?.box ?? null;
    }
    /** Latest value of a compute scalar requested via runScriptAsync options. */
    getComputeScalar(id) {
        return __classPrivateFieldGet(this, _LammpsWorkerClient_latestStep, "f")?.computeScalars?.[id] ?? null;
    }
    getCurrentStep() {
        return __classPrivateFieldGet(this, _LammpsWorkerClient_latestStep, "f")?.step ?? 0;
    }
    getTimestepSize() {
        return __classPrivateFieldGet(this, _LammpsWorkerClient_latestStep, "f")?.timestepSize ?? 0;
    }
    stop() {
        __classPrivateFieldGet(this, _LammpsWorkerClient_instances, "m", _LammpsWorkerClient_send).call(this, { type: "stop" });
        return this;
    }
    dispose() {
        __classPrivateFieldGet(this, _LammpsWorkerClient_instances, "m", _LammpsWorkerClient_send).call(this, { type: "dispose" });
        const failure = new Error("LammpsWorkerClient disposed");
        for (const pending of __classPrivateFieldGet(this, _LammpsWorkerClient_pending, "f").values()) {
            pending.reject(failure);
        }
        __classPrivateFieldGet(this, _LammpsWorkerClient_pending, "f").clear();
        if (__classPrivateFieldGet(this, _LammpsWorkerClient_ownsWorker, "f")) {
            __classPrivateFieldGet(this, _LammpsWorkerClient_worker, "f").terminate?.();
        }
    }
}
_LammpsWorkerClient_worker = new WeakMap(), _LammpsWorkerClient_ownsWorker = new WeakMap(), _LammpsWorkerClient_onOutput = new WeakMap(), _LammpsWorkerClient_onError = new WeakMap(), _LammpsWorkerClient_nextId = new WeakMap(), _LammpsWorkerClient_pending = new WeakMap(), _LammpsWorkerClient_latestStep = new WeakMap(), _LammpsWorkerClient_stepHandler = new WeakMap(), _LammpsWorkerClient_stopRequested = new WeakMap(), _LammpsWorkerClient_instances = new WeakSet(), _LammpsWorkerClient_request = function _LammpsWorkerClient_request(body) {
    const id = __classPrivateFieldGet(this, _LammpsWorkerClient_nextId, "f");
    __classPrivateFieldSet(this, _LammpsWorkerClient_nextId, __classPrivateFieldGet(this, _LammpsWorkerClient_nextId, "f") + 1, "f");
    const message = { id, ...body };
    return new Promise((resolve, reject) => {
        __classPrivateFieldGet(this, _LammpsWorkerClient_pending, "f").set(id, { resolve, reject });
        __classPrivateFieldGet(this, _LammpsWorkerClient_worker, "f").postMessage(message);
    });
}, _LammpsWorkerClient_send = function _LammpsWorkerClient_send(body) {
    __classPrivateFieldGet(this, _LammpsWorkerClient_instances, "m", _LammpsWorkerClient_request).call(this, body).catch((err) => {
        __classPrivateFieldGet(this, _LammpsWorkerClient_onError, "f")?.call(this, err);
    });
}, _LammpsWorkerClient_onMessage = function _LammpsWorkerClient_onMessage(message) {
    switch (message.type) {
        case "response": {
            const pending = __classPrivateFieldGet(this, _LammpsWorkerClient_pending, "f").get(message.id);
            if (!pending) {
                return;
            }
            __classPrivateFieldGet(this, _LammpsWorkerClient_pending, "f").delete(message.id);
            if (message.ok) {
                pending.resolve(message.result);
            }
            else {
                pending.reject(new Error(message.error));
            }
            return;
        }
        case "step":
            __classPrivateFieldSet(this, _LammpsWorkerClient_latestStep, message.data, "f");
            void __classPrivateFieldGet(this, _LammpsWorkerClient_instances, "m", _LammpsWorkerClient_handleStep).call(this, message.data);
            return;
        case "output":
            __classPrivateFieldGet(this, _LammpsWorkerClient_onOutput, "f")?.call(this, message.stream, message.text);
            return;
    }
}, _LammpsWorkerClient_handleStep = async function _LammpsWorkerClient_handleStep(data) {
    try {
        if (__classPrivateFieldGet(this, _LammpsWorkerClient_stepHandler, "f") && !__classPrivateFieldGet(this, _LammpsWorkerClient_stopRequested, "f")) {
            await __classPrivateFieldGet(this, _LammpsWorkerClient_stepHandler, "f").call(this, data);
        }
    }
    catch (err) {
        __classPrivateFieldSet(this, _LammpsWorkerClient_stopRequested, true, "f");
        __classPrivateFieldGet(this, _LammpsWorkerClient_onError, "f")?.call(this, err instanceof Error ? err : new Error(String(err)));
    }
    finally {
        // The worker keeps the simulation paused until this arrives.
        __classPrivateFieldGet(this, _LammpsWorkerClient_instances, "m", _LammpsWorkerClient_send).call(this, { type: __classPrivateFieldGet(this, _LammpsWorkerClient_stopRequested, "f") ? "abortRun" : "stepAck" });
    }
};
//# sourceMappingURL=worker-client.js.map