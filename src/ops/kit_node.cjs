// The operations kit lives at the repository root because the deployed functions load it from
// ../ops. The TypeScript source sits one directory deeper, so this shim keeps the same require
// working in the tests and in the typecheck without moving the file the host ships.
module.exports = require("../../ops/kit_node.cjs");
