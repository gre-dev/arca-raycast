// Resolve @raycast/api and @raycast/utils to local test stubs before loading compiled source.
const Module = require("node:module");
const path = require("node:path");

const apiStub = path.join(__dirname, "stubs", "raycast-api.cjs");
const utilsStub = path.join(__dirname, "stubs", "raycast-utils.cjs");
const originalLoad = Module._load;

Module._load = function (request, parent, isMain) {
  if (request === "@raycast/api") return require(apiStub);
  if (request === "@raycast/utils") return require(utilsStub);
  return originalLoad.call(this, request, parent, isMain);
};
