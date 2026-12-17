// Exercise the installed server and its actual dependencies without opening
// stdio or launching a browser. A generic successful command cannot pass.
if (Number(process.versions.node.split(".")[0]) < 22) process.exit(1);
require("../server/index.cjs").createInspectionServer();
if (typeof fetch === "function" && typeof AbortSignal.any === "function") process.exit(42);
process.exit(1);
