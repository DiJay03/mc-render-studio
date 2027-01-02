import { createContext, useContext, useEffect, useRef, useState, type DragEvent } from 'react';
import { flatten, moveNodes } from '../core/doc';
import { pickBbmodel, pickSchematic } from './imports';
import { showWorlds } from './worlds';
import { pickItems } from './items';
import { ADDABLE_TYPES, NODE_DEFS, type NodeType } from '../core/nodes';
import { addNode } from './fromPack';
import { showMobs } from './mobs';
import { pickPack } from './packs';
import { useStore } from '../core/store';
import { openMenu } from './contextMenu';
import { Icon, nodeIcon } from './icons';

type Drop = { id: string; zone: 'before' | 'inside' | 'after' } | null;
interface Tree {
  /** Vom Standard abweichend auf- oder zugeklappt. Figuren und Modelle sind anfangs zu, alles andere offen. */
  closed: Set<string>; toggleClosed: (id: string) => void;
  drop: Drop; setDrop: (d: Drop) => void;
  renaming: string | null; setRenaming: (id: string | null) => void;
}
const TreeContext = createContext<Tree>(null!);
const startsClosed = (t: NodeType) => t === 'character' || t === 'model';
const DRAG_TYPE = 'application/x-mcrs-node';

export function Outliner() {
  const roots = useStore((s) => s.doc.roots);
  const [closed, setClosed] = useState(new Set<string>());
  const [drop, setDrop] = useState<Drop>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  useEffect(() => {
    const rename = () => {
      const { selection } = useStore.getState();
      const { doc } = useStore.getState();
      if (selection.length && doc.nodes[selection[selection.length - 1]].type !== 'bone') setRenaming(selection[selection.length - 1]);
    };
    window.addEventListener('rename', rename);
    return () => window.removeEventListener('rename', rename);
  }, []);

  // Wird etwas im Viewport ausgewählt, muss es in der Liste sichtbar sein.
  const active = useStore((s) => s.selection[s.selection.length - 1]);
  useEffect(() => {
    const { nodes } = useStore.getState().doc;
    if (!nodes[active]) return;
    setClosed((old) => {
      const next = new Set(old);
      for (let p = nodes[active].parent; p; p = nodes[p].parent) {
        if (startsClosed(nodes[p].type)) next.add(p); else next.delete(p);
      }
      return next;
    });
  }, [active]);

  const toggleClosed = (id: string) => setClosed((old) => {
    const next = new Set(old);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <TreeContext.Provider value={{ closed, toggleClosed, drop, setDrop, renaming, setRenaming }}>
      <section className="panel outliner" aria-label="Szene">
        <header className="panel-head"><h2>Szene</h2><AddMenu /></header>
        <div
          className="tree" role="tree" aria-label="Objekte"
          onClick={(e) => { if (e.target === e.currentTarget) useStore.getState().select([]); }}
          onContextMenu={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); useStore.getState().select([]); openMenu({ x: e.clientX, y: e.clientY, id: null, point: null, block: null }); }}
          onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) e.preventDefault(); }}
          onDrop={(e) => {
            if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
            e.preventDefault();
            dropOn(null, null);
            setDrop(null);
          }}
        >
          {roots.map((id) => <Item key={id} id={id} depth={0} />)}
          {!roots.length && <p className="note">Die Szene ist leer. Mit „Hinzufügen“ legst du das erste Objekt an.</p>}
        </div>
      </section>
    </TreeContext.Provider>
  );
}

const dropOn = (parent: string | null, before: string | null) => {
  const { apply, selection } = useStore.getState();
  apply((d) => moveNodes(d, selection, parent, before));
};

const GROUPS: [string, NodeType[]][] = [
  ['Figuren und Objekte', ['character', 'item', 'text', 'box', 'group']],
  ['Welt', ['blocks', 'plant', 'water', 'plane', 'stage']],
  ['Himmel und Effekte', ['moon', 'clouds', 'effect', 'particles', 'shaft']],
  ['Licht und Kamera', ['sun', 'rim', 'point', 'spot', 'camera']],
];
if (ADDABLE_TYPES.some((t) => !GROUPS.some(([, list]) => list.includes(t)))) throw new Error('Ein Objekttyp fehlt im Menü „Hinzufügen“.');
function AddMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', close); };
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu"><Icon name="plus" />Hinzufügen</button>
      {open && (
        <div className="menu-list add" role="menu">
          {GROUPS.map(([label, types]) => (
            <div key={label} role="group" aria-label={label}>
              <span className="menu-title">{label}</span>
              {label === GROUPS[0][0] && <button role="menuitem" onClick={() => { showMobs(); setOpen(false); }}><Icon name="mob" />Tier oder Monster …</button>}
              {types.map((t) => (
                <button key={t} role="menuitem" onClick={() => { void addNode(t); setOpen(false); }}>
                  <Icon name={nodeIcon(t)} />{NODE_DEFS[t].label}
                </button>
              ))}
            </div>
          ))}
          <div role="group" aria-label="Importieren">
          <span className="menu-title">Importieren</span>
          <button role="menuitem" onClick={() => { pickBbmodel(); setOpen(false); }}><Icon name="model" />Blockbench-Modell …</button>
          <button role="menuitem" onClick={() => { pickSchematic(); setOpen(false); }}><Icon name={nodeIcon('blocks')} />Minecraft-Map (.bp, .schem) …</button>
          <button role="menuitem" onClick={() => { void showWorlds(); setOpen(false); }}><Icon name="plane" />Minecraft-Welt …</button>
          <button role="menuitem" onClick={() => { pickItems(); setOpen(false); }}><Icon name="item" />Item aus PNG …</button>
          <button role="menuitem" onClick={() => { pickPack(); setOpen(false); }}><Icon name="pack" />Texturepack …</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Item({ id, depth }: { id: string; depth: number }) {
  const { closed, toggleClosed, drop, setDrop, renaming, setRenaming } = useContext(TreeContext);
  const node = useStore((s) => s.doc.nodes[id]);
  const selected = useStore((s) => s.selection.includes(id));
  const row = useRef<HTMLDivElement>(null);
  const active = useStore((s) => s.selection[s.selection.length - 1] === id);
  useEffect(() => { if (active) row.current?.scrollIntoView({ block: 'nearest' }); }, [active]);
  if (!node) return null;
  const { select, toggleSelect, patchNode } = useStore.getState();
  const isOpen = closed.has(id) === startsClosed(node.type);
  const isBone = node.type === 'bone';

  const zoneOf = (e: DragEvent<HTMLElement>): NonNullable<Drop>['zone'] => {
    const r = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    return y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'inside';
  };

  const onClick = (e: React.MouseEvent) => {
    const { doc, selection } = useStore.getState();
    if (e.ctrlKey || e.metaKey) return toggleSelect(id);
    if (e.shiftKey && selection.length) {
      const order = flatten(doc);
      const [a, b] = [order.indexOf(selection[selection.length - 1]), order.indexOf(id)].sort((x, y) => x - y);
      const range = order.slice(a, b + 1).filter((x) => x !== id);
      return select([...new Set([...selection.filter((x) => x !== id), ...range]), id]);
    }
    select([id]);
  };

  return (
    <>
      <div
        ref={row} className="item" role="treeitem" aria-selected={selected} aria-expanded={node.children.length ? isOpen : undefined}
        data-drop={drop?.id === id ? drop.zone : undefined} data-hidden={!node.visible || undefined}
        style={{ paddingLeft: 6 + depth * 14 }} draggable={renaming !== id && !isBone}
        onClick={onClick} onDoubleClick={() => { if (!isBone) setRenaming(id); }}
        onContextMenu={(e) => {
          if (renaming === id) return;
          e.preventDefault();
          if (!selected) select([id]);
          useStore.getState().set({ cell: null });
          openMenu({ x: e.clientX, y: e.clientY, id, point: null, block: null });
        }}
        onDragStart={(e) => {
          if (!selected) select([id]);
          e.dataTransfer.setData(DRAG_TYPE, id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => setDrop(null)}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
          e.preventDefault();
          e.stopPropagation();
          const zone = zoneOf(e);
          if (drop?.id !== id || drop.zone !== zone) setDrop({ id, zone });
        }}
        onDragLeave={() => setDrop(null)}
        onDrop={(e) => {
          if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
          e.preventDefault();
          e.stopPropagation();
          const zone = zoneOf(e);
          const { doc } = useStore.getState();
          const siblings = node.parent ? doc.nodes[node.parent].children : doc.roots;
          if (zone === 'inside') dropOn(id, null);
          else dropOn(node.parent, zone === 'before' ? id : siblings[siblings.indexOf(id) + 1] ?? null);
          setDrop(null);
        }}
      >
        <button
          className="twisty" data-open={isOpen || undefined} style={{ visibility: node.children.length ? 'visible' : 'hidden' }}
          aria-label={isOpen ? 'Zuklappen' : 'Aufklappen'} onClick={(e) => { e.stopPropagation(); toggleClosed(id); }}
        ><Icon name="chevron" /></button>
        <Icon name={node.mob ? 'mob' : nodeIcon(node.type)} />
        {renaming === id
          ? <Rename name={node.name} onDone={(name) => { setRenaming(null); if (name) patchNode(id, { name }); }} />
          : <span className="item-name">{node.name}</span>}
        <button
          className="toggle" data-on={node.locked || undefined} aria-pressed={node.locked} title={node.locked ? 'Entsperren' : 'Sperren'}
          aria-label={`${node.name} ${node.locked ? 'entsperren' : 'sperren'}`}
          onClick={(e) => { e.stopPropagation(); patchNode(id, { locked: !node.locked }); }} onDoubleClick={(e) => e.stopPropagation()}
        ><Icon name={node.locked ? 'lock' : 'unlock'} /></button>
        <button
          className="toggle" data-on={!node.visible || undefined} aria-pressed={!node.visible} title={node.visible ? 'Ausblenden' : 'Einblenden'}
          aria-label={`${node.name} ${node.visible ? 'ausblenden' : 'einblenden'}`}
          onClick={(e) => { e.stopPropagation(); patchNode(id, { visible: !node.visible }); }} onDoubleClick={(e) => e.stopPropagation()}
        ><Icon name={node.visible ? 'eye' : 'eyeOff'} /></button>
      </div>
      {isOpen && node.children.map((c) => <Item key={c} id={c} depth={depth + 1} />)}
    </>
  );
}

function Rename({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const cancelled = useRef(false);
  return (
    <input
      className="rename" aria-label="Name" defaultValue={name} autoFocus onFocus={(e) => e.target.select()}
      onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') cancelled.current = true;
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
      }}
      onBlur={(e) => { const v = e.target.value.trim(); onDone(cancelled.current || v === name ? null : v || null); }}
    />
  );
}
