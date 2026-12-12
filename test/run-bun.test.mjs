/**
 * bun 要求测试文件名含 .test/.spec，且 node:test 只能在 bun test runner 内调用，
 * 故 npm test 入口 run-node.mjs 不能被 bun 直跑。
 */
import './run-node.mjs';
