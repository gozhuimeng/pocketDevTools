// GM APIs provided by Via / Tampermonkey / Violentmonkey. Declared as free
// identifiers so they work both in sandboxed managers (TM/VM) and in pages
// where Via injects them on the global object.
declare function GM_setClipboard(data: string, info?: string): void;
declare function GM_getValue(key: string, defaultValue?: unknown): unknown;
declare function GM_setValue(key: string, value: unknown): void;
declare function GM_registerMenuCommand(caption: string, onClick: () => void): unknown;
declare function GM_addStyle(css: string): unknown;
