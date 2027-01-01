/* tslint:disable */

export function check(meta: string, bytes: Uint8Array | number[]): string;

export function compare(meta: string, bytes: Uint8Array | number[]): string;

export function decode(name: string, bytes: Uint8Array | number[]): string;

export function encode(name: string, value: string): Uint8Array;

export function read_book(meta: string, bytes: Uint8Array | number[]): string;

export function read_screen(name: string, rows: number, vram: Uint8Array | number[]): string;

/**
 * Every record of the form's file by the fields of the form: the records that a shop starts with. For the server only.
 */
export function records(meta: string, bytes: Uint8Array | number[]): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly check: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly compare: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly decode: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly encode: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly read_book: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly read_screen: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly records: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_add_to_stack_pointer: (a: number) => number;
    readonly __wbindgen_export: (a: number, b: number) => number;
    readonly __wbindgen_export2: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_export3: (a: number, b: number, c: number) => void;
    readonly __wbindgen_export4: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
