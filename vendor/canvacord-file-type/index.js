// canvacord 6 calls file-type 16's fromBuffer(), which can hang forever on a malformed
// file (GHSA-5v7r-6r5c-r473). package.json points canvacord's "file-type" here, and this
// hands the work to the fixed file-type, installed under the name "file-type-fixed".
// It is an ES module; Node 22.12 and newer can require() it.
const path = require("node:path");

const root = path.resolve(__dirname, "..", "..");
const { fileTypeFromBuffer } = require(require.resolve("file-type-fixed", { paths: [root] }));

exports.fromBuffer = (input) => fileTypeFromBuffer(input);
