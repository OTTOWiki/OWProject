/** 获取当前页面唯一的真实 Game，不向生产代码添加测试接口。 */
export async function gameApi(page) {
  const cdp = await page.context().newCDPSession(page);
  const prototype = await cdp.send('Runtime.evaluate', {
    expression: "import('/js/game.js').then(module => module.Game.prototype)",
    awaitPromise: true,
  });
  const instances = await cdp.send('Runtime.queryObjects', {
    prototypeObjectId: prototype.result.objectId, objectGroup: 'e2e-game',
  });
  const call = async (fn, args = [], { awaitPromise = false } = {}) => {
    const res = await cdp.send('Runtime.callFunctionOn', {
      objectId: instances.objects.objectId,
      functionDeclaration: `function(...args) { if (this.length !== 1) throw new Error('Expected one live game'); return (${fn}).apply(this[0], args); }`,
      arguments: args.map((value) => ({ value })),
      returnByValue: true,
      awaitPromise,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result.value;
  };
  const close = async () => {
    await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'e2e-game' });
    await cdp.detach();
  };
  return { call, close };
}
