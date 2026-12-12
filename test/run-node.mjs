/**
 * Node CLI：npm test / node test/run-node.mjs
 * 经 test/assert.js 桥接 node:test；失败时 Node 自动 exit 1
 */
import './cases.js';
import './cases-node.js';
