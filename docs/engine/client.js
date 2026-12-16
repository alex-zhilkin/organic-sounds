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
var _LammpsClient_instances, _LammpsClient_kokkos, _LammpsClient_setAsyncStepCallback;
import { LammpsWorkerClient } from "./worker-client.js";
const DEFAULT_WORKDIR = "/work";
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function findFirstRunOrMinimizeIndex(lines) {
    return lines.findIndex((line) => /^\s*(run|minimize)(\s|$)/.test(line));
}
function hasActiveAsyncFixBeforeIndex(lines, fixId, index) {
    const escapedId = escapeRegex(fixId);
    const pattern = new RegExp(`^\\s*fix\\s+${escapedId}\\s+\\S+\\s+js/async(\\s|$)`, "m");
    const unfixPattern = new RegExp(`^\\s*unfix\\s+${escapedId}(\\s|$)`, "m");
    let active = false;
    for (let i = 0; i < index; i += 1) {
        const line = lines[i];
        if (pattern.test(line)) {
            active = true;
            continue;
        }
        if (unfixPattern.test(line)) {
            active = false;
        }
    }
    return active;
}
const KOKKOS_MAX_THREADS = 8;
function resolveKokkosOptions(value) {
    if (!value) {
        return null;
    }
    return value === true ? {} : value;
}
/** Explicit `variant` wins; otherwise the `kokkos` flag selects "kokkos". */
function resolveVariant(options) {
    if (options.variant) {
        return options.variant;
    }
    return options.kokkos ? "kokkos" : "serial";
}
function defaultKokkosThreads() {
    const hardware = typeof navigator !== "undefined" && Number.isFinite(navigator.hardwareConcurrency)
        ? navigator.hardwareConcurrency
        : 4;
    return Math.min(Math.max(1, hardware), KOKKOS_MAX_THREADS);
}
function kokkosStartArgs(options) {
    const threads = Math.min(Math.max(1, options.threads ?? defaultKokkosThreads()), KOKKOS_MAX_THREADS);
    const args = ["-k", "on", "t", String(threads)];
    if (options.suffix !== false) {
        args.push("-sf", "kk");
    }
    return args;
}
// The Emscripten module is built with memory growth enabled. When the WASM
// heap grows, the underlying ArrayBuffer is detached and the module's HEAP*
// views are replaced with fresh ones. We must therefore resolve the heap view
// from the module on every access rather than caching it, otherwise a large
// run that grows memory leaves us holding a detached buffer ("Cannot perform
// Construct on a detached ArrayBuffer").
function resolveHeap(module, type) {
    const Scalar = module.ScalarType ?? {};
    if (type === (Scalar.Float64 ?? 1) && module.HEAPF64)
        return module.HEAPF64;
    if (type === (Scalar.Int32 ?? 2) && module.HEAP32)
        return module.HEAP32;
    if (type === (Scalar.Int64 ?? 3))
        return module.HEAP64 ?? module.HEAP32;
    return module.HEAPF32;
}
function buildShiftMap(module) {
    const Scalar = module.ScalarType ?? {};
    const map = new Map();
    map.set(Scalar.Float32 ?? 0, 2);
    map.set(Scalar.Float64 ?? 1, 3);
    map.set(Scalar.Int32 ?? 2, 2);
    map.set(Scalar.Int64 ?? 3, 3);
    return map;
}
function viewToTyped(module, shifts, view, copy) {
    if (!view || !view.ptr || !view.length) {
        const empty = module.HEAPF32.subarray(0, 0);
        return copy ? empty.slice() : empty;
    }
    const heap = resolveHeap(module, view.type);
    const shift = shifts.get(view.type) ?? 2;
    // Divide instead of >>: bitwise ops truncate to 32 bits, which corrupts
    // pointers above 2GB (possible with memory growth, and in KOKKOS builds).
    const start = view.ptr / (1 << shift);
    const typed = heap.subarray(start, start + view.length);
    return copy ? typed.slice() : typed;
}
function toParticleResult(client, wrapped, copy) {
    const snap = wrapped ? client.instance.syncParticlesWrapped() : client.instance.syncParticles();
    const positions = viewToTyped(client.module, client._shifts, snap.positions, copy);
    const ids = viewToTyped(client.module, client._shifts, snap.ids, copy);
    const types = viewToTyped(client.module, client._shifts, snap.types, copy);
    return { count: snap.count, positions, ids, types, snapshot: snap };
}
function toBondResult(client, wrapped, copy) {
    const snap = wrapped ? client.instance.syncBondsWrapped() : client.instance.syncBonds();
    const first = viewToTyped(client.module, client._shifts, snap.first, copy);
    const second = viewToTyped(client.module, client._shifts, snap.second, copy);
    return { count: snap.count, first, second, snapshot: snap };
}
function toBoxResult(client, copy) {
    const snap = client.instance.syncSimulationBox();
    const matrix = viewToTyped(client.module, client._shifts, snap.matrix, copy);
    const origin = viewToTyped(client.module, client._shifts, snap.origin, copy);
    const lengths = viewToTyped(client.module, client._shifts, snap.lengths, copy);
    return { matrix, origin, lengths, snapshot: snap };
}
export class LammpsClient {
    constructor(module, instance, options = {}) {
        _LammpsClient_instances.add(this);
        _LammpsClient_kokkos.set(this, void 0);
        this.module = module;
        this.instance = instance;
        this.workdir = options.workdir ?? DEFAULT_WORKDIR;
        this._shifts = buildShiftMap(module);
        // "atomify" is itself a KOKKOS/pthreads build, so every non-serial
        // variant starts with Kokkos arguments; the `kokkos` option only tunes
        // threads/suffix when a threaded variant is selected.
        const variant = resolveVariant(options);
        __classPrivateFieldSet(this, _LammpsClient_kokkos, variant === "serial" ? null : resolveKokkosOptions(options.kokkos) ?? {}, "f");
        try {
            module.FS.mkdir(this.workdir);
        }
        catch {
            /* already exists */
        }
        module.FS.chdir(this.workdir);
    }
    static async create(moduleOptions = {}, clientOptions = {}) {
        if (clientOptions.worker) {
            return createWorkerBackedClient(moduleOptions, clientOptions, clientOptions.worker);
        }
        // The wasm modules are imported lazily so that consumers (and CI
        // variants) only need the artifact they actually use.
        const variant = resolveVariant(clientOptions);
        const factory = variant === "atomify"
            ? (await import("./cpp/lammps-atomify.js")).default
            : variant === "kokkos"
                ? (await import("./cpp/lammps-kokkos.js")).default
                : (await import("./cpp/lammps.js")).default;
        const module = await factory(moduleOptions);
        const instance = new module.LAMMPSWeb();
        return new LammpsClient(module, instance, clientOptions);
    }
    start() {
        if (__classPrivateFieldGet(this, _LammpsClient_kokkos, "f")) {
            this.instance.startWithArgs(kokkosStartArgs(__classPrivateFieldGet(this, _LammpsClient_kokkos, "f")));
        }
        else {
            this.instance.start();
        }
        return this;
    }
    stop() {
        this.instance.stop();
        return this;
    }
    dispose() {
        this.stop();
    }
    advance(steps = 1, options = {}) {
        const pre = options.applyPre ?? false;
        const post = options.applyPost ?? false;
        this.instance.advance(steps, pre, post);
        return this;
    }
    runCommand(command) {
        this.instance.runCommand(command);
        return this;
    }
    runScript(script) {
        const normalized = script.endsWith("\n") ? script : `${script}\n`;
        this.instance.runScript(normalized);
        return this;
    }
    runScriptAsync(script, callback, options = { every: 1 }) {
        const { every, fixId = "jsasync", wrapped = false, copy = true, computeScalars } = options;
        __classPrivateFieldGet(this, _LammpsClient_instances, "m", _LammpsClient_setAsyncStepCallback).call(this, callback, { wrapped, copy, computeScalars });
        const normalizedScript = script.endsWith("\n") ? script : `${script}\n`;
        const scriptLines = normalizedScript.trimEnd().split("\n");
        const hookIndex = findFirstRunOrMinimizeIndex(scriptLines);
        const definesFix = hasActiveAsyncFixBeforeIndex(scriptLines, fixId, hookIndex === -1 ? scriptLines.length : hookIndex);
        // Unless the script manages its own js/async fix, install (or retune)
        // ours up front. installAsyncFix works before the simulation box exists,
        // so runs inside include'd files and jump loops fire the callback too —
        // no script text injection. Caveat: a `clear` command inside the script
        // wipes all fixes including this one; runs after it won't yield.
        if (!definesFix) {
            try {
                this.instance.installAsyncFix(fixId, every);
            }
            catch (err) {
                __classPrivateFieldGet(this, _LammpsClient_instances, "m", _LammpsClient_setAsyncStepCallback).call(this, null);
                throw err;
            }
        }
        let done;
        try {
            const result = this.instance.runScript(normalizedScript);
            done =
                result && typeof result.then === "function"
                    ? result
                    : Promise.resolve();
        }
        catch (err) {
            __classPrivateFieldGet(this, _LammpsClient_instances, "m", _LammpsClient_setAsyncStepCallback).call(this, null);
            throw err;
        }
        return done
            .then(() => {
            __classPrivateFieldGet(this, _LammpsClient_instances, "m", _LammpsClient_setAsyncStepCallback).call(this, null);
            return this;
        })
            .catch((err) => {
            __classPrivateFieldGet(this, _LammpsClient_instances, "m", _LammpsClient_setAsyncStepCallback).call(this, null);
            throw err;
        });
    }
    runInput(path, content) {
        this.writeFile(path, content);
        this.instance.runFile(path);
        return this;
    }
    setAsyncStepFrequency(every, fixId = "jsasync") {
        return this.instance.setAsyncStepFrequency(fixId, every);
    }
    writeFile(path, content) {
        this.module.FS.writeFile(path, content);
        return this;
    }
    removeFile(path) {
        this.module.FS.unlink(path);
        return this;
    }
    syncParticles(options = {}) {
        const wrapped = options.wrapped ?? false;
        const copy = options.copy ?? false;
        return toParticleResult(this, wrapped, copy);
    }
    syncBonds(options = {}) {
        const wrapped = options.wrapped ?? false;
        const copy = options.copy ?? false;
        return toBondResult(this, wrapped, copy);
    }
    syncBox(options = {}) {
        const copy = options.copy ?? false;
        return toBoxResult(this, copy);
    }
    getComputeScalar(id) {
        const value = this.instance.getComputeScalar(id);
        return Number.isFinite(value) ? value : null;
    }
    getComputeScalars(ids) {
        const scalars = {};
        for (const id of ids) {
            scalars[id] = this.getComputeScalar(id);
        }
        return scalars;
    }
    getCurrentStep() {
        return this.instance.getCurrentStep();
    }
    getTimestepSize() {
        return this.instance.getTimestepSize();
    }
}
_LammpsClient_kokkos = new WeakMap(), _LammpsClient_instances = new WeakSet(), _LammpsClient_setAsyncStepCallback = function _LammpsClient_setAsyncStepCallback(callback, options = {}) {
    if (callback === null) {
        this.instance.setAsyncStepCallback(undefined, undefined);
        return this;
    }
    const { wrapped = false, copy = true, computeScalars } = options;
    const computeScalarIds = computeScalars ? [...computeScalars] : [];
    const module = this.module;
    const waiter = (promise, donePtr, errPtr) => {
        promise.then(() => {
            module.HEAP32[donePtr / 4] = 1;
        }, (err) => {
            module.HEAP32[errPtr / 4] = 1;
            module.HEAP32[donePtr / 4] = 1;
            module.__lammpsAsyncError = err;
        });
    };
    this.instance.setAsyncStepCallback((step) => {
        const stepValue = typeof step === "bigint" ? Number(step) : step;
        const normalizedStep = Number.isFinite(stepValue) ? stepValue : 0;
        const data = {
            step: normalizedStep,
            particles: this.syncParticles({ wrapped, copy }),
            bonds: this.syncBonds({ wrapped, copy }),
            box: this.syncBox({ copy })
        };
        if (computeScalarIds.length > 0) {
            data.computeScalars = this.getComputeScalars(computeScalarIds);
        }
        return callback(data);
    }, waiter);
    return this;
};
function toOutputWriter(value) {
    return typeof value === "function" ? value : undefined;
}
function createDefaultWorker() {
    if (typeof Worker === "undefined") {
        throw new Error("Web Workers are not available in this environment; pass { worker: <Worker instance> } instead");
    }
    return new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
}
async function createWorkerBackedClient(moduleOptions, clientOptions, worker) {
    const ownsWorker = worker === true;
    const target = worker === true ? createDefaultWorker() : worker;
    const print = toOutputWriter(moduleOptions.print);
    const printErr = toOutputWriter(moduleOptions.printErr);
    const options = {
        workdir: clientOptions.workdir,
        onError: clientOptions.onError,
        kokkos: clientOptions.kokkos,
        variant: clientOptions.variant
    };
    if (print || printErr) {
        options.onOutput = (stream, text) => {
            if (stream === "stdout") {
                print?.(text);
            }
            else {
                printErr?.(text);
            }
        };
    }
    return LammpsWorkerClient.create(target, options, ownsWorker);
}
export async function createLammps(moduleOptions = {}, clientOptions = {}) {
    if (clientOptions.worker) {
        return createWorkerBackedClient(moduleOptions, clientOptions, clientOptions.worker);
    }
    return LammpsClient.create(moduleOptions, {
        workdir: clientOptions.workdir,
        onError: clientOptions.onError,
        kokkos: clientOptions.kokkos,
        variant: clientOptions.variant
    });
}
/** Loads the serial wasm module. Lazy: the module file is only fetched on call. */
export async function createModule(options = {}) {
    const factory = (await import("./cpp/lammps.js")).default;
    return factory(options);
}
export { LammpsWorkerClient } from "./worker-client.js";
//# sourceMappingURL=client.js.map