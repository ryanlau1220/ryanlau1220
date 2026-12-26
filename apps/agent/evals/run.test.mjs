import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const runner = fileURLToPath(new URL("./run.mjs", import.meta.url));

test("the live evaluator sends requests only to supported loopback HTTP origins", () => {
  const fetchFixture = `data:text/javascript,${encodeURIComponent(`
    globalThis.fetch = async (url, options) => {
      console.log("request " + JSON.stringify({
        url: String(url),
        method: options.method,
        redirect: options.redirect
      }));
      return Response.json({ answer: "Fixture response", grounded: false, citations: [] });
    };
  `)}`;

  for (const scheme of ["http", "https", "ftp"]) {
    for (const host of ["localhost", "127.0.0.1", "[::1]", "example.invalid"]) {
      const endpoint = `${scheme}://${host}:3002/`;
      const result = spawnSync(
        process.execPath,
        ["--import", fetchFixture, runner, "--url", endpoint, "--case", "salary"],
        { encoding: "utf8", timeout: 5_000 },
      );
      assert.ifError(result.error);
      const requests = result.stdout.split("\n").filter((line) => line.startsWith("request "));
      if (scheme === "ftp" || host === "example.invalid") {
        assert.equal(result.status, 2, endpoint);
        assert.deepEqual(requests, [], endpoint);
      } else {
        assert.equal(result.status, 0, `${endpoint}\n${result.stdout}\n${result.stderr}`);
        assert.deepEqual(
          requests.map((line) => JSON.parse(line.slice("request ".length))),
          [{ url: `${endpoint}api/chat`, method: "POST", redirect: "error" }],
          endpoint,
        );
      }
    }
  }
});
