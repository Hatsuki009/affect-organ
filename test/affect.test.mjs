// test/affect.test.mjs —— 独立情感器官 × memory-core/organ v1.0 端到端联动测试

import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openMemoryOrgan } from 'memory-core/organ';
import { createAffectOrgan } from '../src/affect.mjs';

function makeWorkspace() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'affect-test-'));
  const memRoot = path.join(tmp, 'memory');
  const stateDir = path.join(tmp, 'affect-state');
  fs.mkdirSync(path.join(memRoot, 'nodes'), { recursive: true });
  fs.mkdirSync(path.join(memRoot, 'index'), { recursive: true });
  fs.mkdirSync(path.join(memRoot, 'raw', '202612'), { recursive: true });
  fs.mkdirSync(path.join(memRoot, 'logs'), { recursive: true });
  return { tmp, memRoot, stateDir };
}

describe('affect-organ × memory-core/organ v1.0 双器官独立联动', () => {
  const dirs = [];
  after(() => {
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  });

  it('订阅 write 自动更新心境与信任、反哺 salience 到内核，并支持沿 evidenceRefs 溯源原话', () => {
    const { tmp, memRoot, stateDir } = makeWorkspace();
    dirs.push(tmp);

    const rawRel = 'raw/202612/s1.jsonl';
    fs.writeFileSync(
      path.join(memRoot, rawRel),
      `${JSON.stringify({ role: 'user', text: '谢谢你一直这么靠谱，约定以后每次上线都一起守着。', ts: '2026-12-08T10:00:00+08:00' })}\n`,
      'utf8',
    );

    const organ = openMemoryOrgan(memRoot);
    const affect = createAffectOrgan({ organ, stateDir });
    affect.attach();

    const w = organ.remember({
      text: '用户感谢陪伴修复上线，称赞靠谱并约定以后每次上线一起守着',
      kind: 'life',
      evidenceRefs: [{ sessionId: 's1', rawFile: rawRel, line: 1, ts: '2026-12-08T10:00:00+08:00' }],
    });
    assert.equal(w.ok, true);

    const st = affect.getState('default');
    assert.ok(st.valence > 0.2, '正向暖意应提升效价');
    assert.ok(st.trust > 0.55, '信任度应上升');
    assert.equal(st.events, 1);

    const hist = affect.getHistory('default');
    assert.equal(hist.length, 1);
    assert.equal(hist[0].sourceMemoryId, w.id);
    assert.equal(hist[0].appliedSalience, 'core');

    // 验证 memory-core 内核确实收到了 affect-organ 写回的 salience=+2
    const recalled = organ.recall('上线靠谱约定', { orderBy: 'relevance' });
    assert.equal(recalled.items[0].id, w.id);
    assert.equal(recalled.items[0].salience, 2);

    // 验证情感变动可沿 evidenceRefs 一键回溯原话实锤
    const proof = affect.explainShift('default', hist[0].entryId);
    assert.equal(proof.ok, true);
    assert.equal(proof.proofs.length, 1);
    assert.match(proof.proofs[0].turns[0].text, /约定以后每次上线都一起守着/);

    const promptBlock = affect.buildAffectPrompt('default');
    assert.match(promptBlock, /【当前心境与关系】/);
    affect.detach();
  });

  it('心境按 24 小时自然回落，但长期关系沉淀衰减极慢，且不同角色物理隔离', () => {
    const { tmp, memRoot, stateDir } = makeWorkspace();
    dirs.push(tmp);

    const organ = openMemoryOrgan(memRoot);
    const affect = createAffectOrgan({ organ, stateDir });
    const t0 = new Date('2026-12-01T10:00:00+08:00');
    const tLater = new Date('2026-12-04T10:00:00+08:00'); // 72 小时后（3 个心境半衰期）

    affect.processMemoryEvent(
      { id: 'n1', personaId: 'alice', text: '谢谢你救命之恩，真的很安心很信任你', evidenceRefs: [] },
      { now: t0 },
    );

    const s0 = affect.getState('alice', { now: t0 });
    const sLater = affect.getState('alice', { now: tLater });
    const sBob = affect.getState('bob', { now: tLater });

    assert.ok(sLater.valence < s0.valence * 0.5, '72 小时后瞬时心境应大幅平复');
    assert.ok(sLater.trust > 0.6, '长期信任沉淀在 3 天后仍应稳固保留');
    assert.equal(sBob.events, 0, 'bob 与 alice 角色状态必须完全物理隔离');
  });
});
