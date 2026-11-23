// 把 node:sqlite 包成 D1 的最小接口：prepare/bind/first/run/batch。
// 仅供测试使用，用来验证迁移与 D1Store 的 SQL。
export function toD1(db) {
  const prepare = (sql) => {
    const statement = (...params) => ({
      bind: (...args) => statement(...args),
      first: async () => db.prepare(sql).get(...params) ?? null,
      run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...params).changes) } }),
    });
    return statement();
  };

  return {
    prepare,
    batch: async (statements) => {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    },
  };
}
