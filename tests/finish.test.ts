/// <reference types="vite/client" />
import readme from '../README.md?raw';
import { describe, expect, it } from 'vitest';
import { helpKeys } from '../src/core/shortcuts';
import { useStore } from '../src/core/store';
import { worldMatrix } from '../src/core/doc';
import { Pace } from '../src/render/LiveImage';

describe('Feinschliff', () => {
  it('README und Hilfe nennen dieselben Tastenkürzel', () => {
    const rows = readme.split('\n').filter((l) => /^\| /.test(l)).slice(1).sort();
    expect(rows).toEqual(helpKeys().flatMap((g) => g.keys).map(([k, t]) => `| ${k} | ${t} |`).sort());
  });
  it('Pfeiltasten verschieben in Weltachsen, als ein Undo-Schritt', () => {
    const s = useStore.getState();
    s.add('group');
    const group = useStore.getState().selection[0];
    s.patchNode(group, { rotation: [0, 90, 0], scale: [2, 2, 2] });
    s.add('box');
    const box = useStore.getState().selection[0];
    s.apply((d) => ({ ...d, roots: d.roots.filter((r) => r !== box), nodes: { ...d.nodes, [box]: { ...d.nodes[box], parent: group }, [group]: { ...d.nodes[group], children: [box] } } }));
    const at = () => worldMatrix(useStore.getState().doc, box).elements.slice(12, 15);
    const before = at(), undo = useStore.getState().past.length;
    s.nudge([0.25, 0, 0]);
    s.nudge([0.25, 0, 0]);
    expect(at()[0] - before[0]).toBeCloseTo(0.5, 5);
    expect(at()[2]).toBeCloseTo(before[2], 5);
    expect(useStore.getState().past.length).toBe(undo + 1);
  });
  it('Bildtempo: grob bei Ruckeln, wieder scharf bei Luft, nie unter 35 %', () => {
    const p = new Pace();
    for (let i = 0; i < 100; i++) p.add(200);
    expect(p.scale).toBe(0.35);
    for (let i = 0; i < 100; i++) p.add(16.7);
    expect(p.scale).toBe(1);
    for (let i = 0; i < 100; i++) p.add(25);
    expect(p.scale).toBe(1);
  });
});
