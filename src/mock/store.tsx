/** Phase-2 shim: the mock store is retired — pages that imported it
 *  now get the real persistent store. Imports migrate to data/store
 *  properly as each page is touched. */
export { StoreProvider as MockStoreProvider, useStore } from "../data/store";
