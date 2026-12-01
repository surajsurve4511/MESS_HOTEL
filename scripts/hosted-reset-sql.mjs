/** Convert only pg_dump's known psql guard lines to a single atomic server request. */
export function atomicResetSql(sql) {
  const executable = sql.split('\n').filter(line => !/^\\(?:un)?restrict [A-Za-z0-9]+\s*$/.test(line)).join('\n');
  if (/^\\/m.test(executable)) throw Error('Unexpected psql command in reset artifact');
  return `BEGIN;\n${executable}\nCOMMIT;`;
}
