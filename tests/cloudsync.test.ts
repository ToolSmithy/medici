/** The connections-sync decision rule (TSMR §5c, ported from
 *  Cicero's unit-tested sync) — including the V1.1 first-contact
 *  guardrail regression: a fresh sign-in with nothing linked locally
 *  must always PULL, never clobber the cloud copy. */
import { describe, expect, it } from "vitest";
import { decideSync, type SyncSnapshot } from "../src/data/cloudsync";

const base: SyncSnapshot = {
  hasLocal: true, localDirty: false, localModified: 0,
  hasRemote: true, remoteModified: 0, lastKnownRemote: 0,
};

describe("connections sync decisions", () => {
  it("no cloud copy yet: push when linked, nothing when empty", () => {
    expect(decideSync({ ...base, hasRemote: false })).toBe("push");
    expect(decideSync({ ...base, hasRemote: false, hasLocal: false }))
      .toBe("none");
  });

  it("FIRST CONTACT: fresh sign-in with nothing local always pulls", () => {
    // born "locally modified" (sign-in time) — must still pull
    expect(decideSync({
      ...base, hasLocal: false, localDirty: true,
      localModified: 2000, remoteModified: 1000, lastKnownRemote: 0,
    })).toBe("pull");
  });

  it("remote changed elsewhere, local clean: pull", () => {
    expect(decideSync({
      ...base, remoteModified: 2000, lastKnownRemote: 1000,
    })).toBe("pull");
  });

  it("true conflict: newest side wins", () => {
    expect(decideSync({
      ...base, localDirty: true, localModified: 3000,
      remoteModified: 2000, lastKnownRemote: 1000,
    })).toBe("push");
    expect(decideSync({
      ...base, localDirty: true, localModified: 1500,
      remoteModified: 2000, lastKnownRemote: 1000,
    })).toBe("pull");
  });

  it("local rotation with a quiet cloud: push", () => {
    expect(decideSync({
      ...base, localDirty: true,
      remoteModified: 1000, lastKnownRemote: 1000,
    })).toBe("push");
  });

  it("linked here AND a cloud copy exists (never synced): newest wins", () => {
    // linking locally marks the profile dirty, so first contact with
    // an existing cloud copy is the conflict branch — newest side wins
    expect(decideSync({
      ...base, localDirty: true, localModified: 2000,
      remoteModified: 1000, lastKnownRemote: 0,
    })).toBe("push");
    expect(decideSync({
      ...base, localDirty: true, localModified: 500,
      remoteModified: 1000, lastKnownRemote: 0,
    })).toBe("pull");
  });

  it("everything in step: nothing to do", () => {
    expect(decideSync({
      ...base, remoteModified: 1000, lastKnownRemote: 1000,
    })).toBe("none");
  });

  it("deliberate unlink still pushes (the account HAS synced)", () => {
    expect(decideSync({
      ...base, hasLocal: false, localDirty: true,
      localModified: 3000, remoteModified: 2000, lastKnownRemote: 2000,
    })).toBe("push");
  });
});
