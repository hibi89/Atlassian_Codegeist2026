import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { inspectDependencies } from "./dependency-inventory.mjs";

export const serverNoticeFile = "THIRD_PARTY_NOTICES.txt";

// Package paths observed in the Forge 3.4.0 backend bundle's source map.
export const serverPackagePaths = [
  "node_modules/@forge/api",
  "node_modules/@forge/auth",
  "node_modules/@forge/egress",
  "node_modules/@forge/i18n",
  "node_modules/@forge/kvs",
  "node_modules/@forge/resolver",
  "node_modules/lodash",
  "node_modules/tslib"
];

export function distributionNotices(base, lock, packagePaths) {
  const packages = Object.fromEntries(packagePaths.map(packagePath => [packagePath, lock.packages[packagePath]]));
  const { inventory, noticeSections } = inspectDependencies(base, { packages });
  for (const entry of inventory) {
    if (entry.installed && entry.review_reasons.length === 0) continue;
    // The author restored MIT for the 4.4.5 release but removed the separate notice.
    if (entry.path !== "node_modules/iframe-resizer" || entry.version !== "4.4.5" ||
        entry.installed_license !== "MIT" || entry.license !== "MIT" ||
        entry.review_reasons.join() !== "LICENSE_FILE_MISSING") {
      throw new Error("PACKAGED_LICENSE_REVIEW_REQUIRED " + entry.path);
    }
    const notice = readFileSync(path.join(base, "licenses/iframe-resizer-4.4.5.MIT.txt"), "utf8").replaceAll("\r\n", "\n");
    const digest = createHash("sha256").update(notice).digest("hex");
    if (digest !== "d87495171ce8c68461183d63257690d066eaf8a7946c7999a3da51cbdb7c66b5") {
      throw new Error("IFRAME_RESIZER_NOTICE_HASH_MISMATCH");
    }
    noticeSections.push("===== iframe-resizer@4.4.5 / MIT =====\nCopyright © 2013–24 David J. Bradshaw\n\n" + notice);
  }
  return "HAE TrustFlow — Third-party notices\n\n" + noticeSections.join("\n\n") + "\n";
}
