import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { commands, OWNER_PLACEHOLDER, quickstart, realmPath, validName } from "./adopt";
import { getNetwork } from "./network";

const net = { ...getNetwork(), name: "gnodev" as const, chainId: "dev", rpc: "http://127.0.0.1:26657" };
const ns = net.ns;

describe("/adopt quick-start", () => {
  it("fills in this network's paths and watcher", () => {
    const code = quickstart(net, { owner: ns, name: "myvault" });
    expect(code).toContain(`"gno.land/p/${ns}/antibody"`);
    expect(code).toContain(`"gno.land/r/${ns}/registry"`);
    expect(code).toContain(`Guardian: address("${net.guardian}")`);
    expect(code).toContain("shield.Guard(0, cur, func()");
    expect(quickstart(net, { owner: "", name: "x" })).toContain(OWNER_PLACEHOLDER);
  });
  it("quotes the display name for the shell", () => {
    const c = commands(net, { owner: ns, name: "myvault" }, "Bob's vault; rm -rf /");
    expect(c.enroll).toContain(`-args 'Bob'\\''s vault; rm -rf /'`);
    expect(c.enroll).toContain(`-args ${realmPath({ owner: ns, name: "myvault" })}`);
    expect(c.trust).toContain(`-func TrustReporter`);
  });
  it("validates realm names", () => {
    expect(validName("my_vault2")).toBe(true);
    for (const bad of ["", "2x", "My", "a-b", "a".repeat(40)]) expect(validName(bad)).toBe(false);
  });

  // The generated code must compile against the real guard and registry.
  const gno = path.join(homedir(), "go/bin/gno");
  const root = path.resolve(__dirname, "../../gno");
  it.skipIf(!existsSync(gno))("compiles with gno", () => {
    const dir = path.join(root, "r", ns, "zadoptcheck");
    mkdirSync(dir, { recursive: true });
    try {
      writeFileSync(path.join(dir, "gnomod.toml"), `module = "gno.land/r/${ns}/zadoptcheck"\ngno = "0.9"\n`);
      writeFileSync(path.join(dir, "realm.gno"), quickstart(net, { owner: ns, name: "zadoptcheck" }));
      writeFileSync(
        path.join(dir, "z_guard_filetest.gno"),
        `// PKGPATH: gno.land/r/${ns}/user\npackage user\n\nimport "gno.land/r/${ns}/zadoptcheck"\n\nfunc main(cur realm) {\n\tzadoptcheck.Withdraw(cross(cur), 5)\n}\n\n// Error:\n// ANTIBODY:INVARIANT:non-negative:post-call check failed\n`,
      );
      execFileSync(gno, ["test", `./r/${ns}/zadoptcheck`], { cwd: root, stdio: "pipe", timeout: 120_000 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 150_000);
});
