/** Explicit hosted coverage selection; never reuse local auto-confirmation. Codex, 2026-10-31. */
export function hostedTestScope(args) {
  const flags = args.filter(arg => arg.startsWith('--scope='));
  if (flags.length > 1) throw Error('Specify one hosted scope.');
  const scope = flags[0]?.slice('--scope='.length) ?? 'core';
  if (!['core', 'all'].includes(scope)) throw Error('Hosted scope must be core or all.');
  return {
    scope,
    selection: scope === 'all' ? '@smoke|@read|@write|@auth anonymous|@auth hosted'
      : '@smoke /(messes|settings|team|mess/)|@smoke unknown|@read (attendance|plan modal|reports:)|@write (fixed membership:|meals:|location:|team:|menu:)|@auth anonymous',
    args: args.filter(arg => !arg.startsWith('--scope=')),
  };
}
