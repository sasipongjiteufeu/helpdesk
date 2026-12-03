import { canonicalJson, computeVersionHash, sha256Hex, verifyChain } from './repair-form-integrity';

describe('repair form integrity (fingerprint chain)', () => {
  function chain(count: number) {
    const versions: any[] = [];
    let prevHash: string | null = null;
    for (let versionNo = 1; versionNo <= count; versionNo++) {
      const base = {
        versionNo,
        event: 'AGENT_SIGNED',
        actorRef: 'agent-1',
        createdAt: new Date(Date.UTC(2026, 11, versionNo, 3, 0, 0)),
        snapshot: canonicalJson({ v: versionNo, ticket: { title: 'คอมเปิดไม่ติด' } }),
        prevHash,
      };
      const contentHash = computeVersionHash({ ...base, actorId: base.actorRef });
      versions.push({ ...base, contentHash });
      prevHash = contentHash;
    }
    return versions;
  }

  it('produces the same canonical JSON regardless of key order', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: null } }))
      .toBe(canonicalJson({ a: { c: null, d: [2, { y: 2, z: 1 }] }, b: 1 }));
    expect(canonicalJson({ at: new Date('2026-12-03T00:00:00.000Z') })).toBe('{"at":"2026-12-03T00:00:00.000Z"}');
  });

  it('hashes with SHA-256 hex', () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('accepts an untouched chain', () => {
    expect(verifyChain(chain(3))).toBe('OK');
    expect(verifyChain(chain(3).reverse())).toBe('OK');
  });

  it('detects an edited snapshot', () => {
    const versions = chain(3);
    versions[1].snapshot = versions[1].snapshot.replace('คอมเปิดไม่ติด', 'แก้แล้ว');
    expect(verifyChain(versions)).toBe('BROKEN');
  });

  it('detects a removed middle version', () => {
    const versions = chain(3);
    versions.splice(1, 1);
    expect(verifyChain(versions)).toBe('BROKEN');
  });

  it('detects a rewired prevHash', () => {
    const versions = chain(3);
    versions[2].prevHash = versions[0].contentHash;
    expect(verifyChain(versions)).toBe('BROKEN');
  });

  it('detects a changed actor or time', () => {
    const a = chain(2);
    a[0].actorRef = 'someone-else';
    expect(verifyChain(a)).toBe('BROKEN');
    const b = chain(2);
    b[1].createdAt = new Date(Date.UTC(2027, 0, 1));
    expect(verifyChain(b)).toBe('BROKEN');
  });

  it('treats an empty history as broken', () => {
    expect(verifyChain([])).toBe('BROKEN');
  });
});
