const read = 'orchestration:read';
const operate = 'orchestration:operate';
const filesRead = 'filesystem:read';
const filesWrite = 'filesystem:write';

export const t3Access = Object.freeze({
  read: {
    name: 'Csak olvasás',
    description: 'Állapot, szolgáltatók és modellek megtekintése.',
    scopes: [read],
    args: ['pair', '--scope', read],
  },
  editor: {
    name: 'Szerkesztő',
    description: 'Feladatindítás és munkaterületi fájlműveletek.',
    scopes: [read, operate, filesRead, filesWrite],
    args: ['pair', '--scope', read, '--scope', operate, '--scope', filesRead, '--scope', filesWrite],
  },
  full: {
    name: 'Teljes hozzáférés',
    description: 'A T3 Code alapértelmezett teljes klienshozzáférése, terminál- és beállítási jogosultságokkal.',
    scopes: [
      read, operate, 'settings:write', 'providers:manage', 'environment:maintain',
      'preview:operate', 'diagnostics:read', 'terminal:read', 'terminal:operate',
      'source-control:write', filesRead, filesWrite, 'relay:read', 'access:read', 'access:write', 'relay:write',
    ],
    args: ['pair'],
  },
});

export const t3PairCommand = (mode) => ['t3', ...t3Access[mode].args].join(' ');

export function matchesT3Access(mode, scopes) {
  const expected = t3Access[mode]?.scopes;
  return Boolean(expected && Array.isArray(scopes) && scopes.length === expected.length
    && expected.every((scope) => scopes.includes(scope)));
}
